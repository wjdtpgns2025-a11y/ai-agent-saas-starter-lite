import { NextResponse } from 'next/server';
import { z } from 'zod';
import { runAgentLoop } from '@/lib/agent/loop';
import { buildSystemPrompt } from '@/lib/agent/service';
import type { AgentStreamEvent } from '@/lib/agent/stream-events';
import { resolveAgentRuntime } from '@/lib/agent/providers';
import { TOOLS, type ToolContext } from '@/lib/agent/tools';
import {
  calculateCostUsd,
  calculateCreditsForUsage,
  FREE_MAX_STEPS,
  type TokenUsage,
} from '@/lib/credits';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const bodySchema = z.object({
  model: z.string().max(64).optional(),
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().min(1).max(12_000),
      }),
    )
    .min(1)
    .max(40),
});

/**
 * POST /api/chat
 *
 * Stateless streaming agent endpoint (Server-Sent Events, `data: <JSON>\n\n`).
 *   - Resolves the provider: OpenAI when OPENAI_API_KEY is set, otherwise the
 *     Demo Simulator (same loop, same tool executor).
 *   - Streams text deltas, executes tool calls, and computes token cost +
 *     credits after EVERY inference step so the browser-side credit counter can
 *     deduct them.
 *
 * There is no auth, database or billing call here — those are part of the Pro
 * edition. Free Lite keeps the agent loop and the credit math pure and portable.
 */
export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ code: 'invalid_request', message: 'Request body must be JSON.' }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { code: 'invalid_request', message: 'Messages must be a non-empty array of { role, content }.' },
      { status: 400 },
    );
  }

  const messages = parsed.data.messages;
  if (messages[messages.length - 1].role !== 'user') {
    return NextResponse.json({ code: 'invalid_request', message: 'The last message must come from the user.' }, { status: 400 });
  }

  try {
    const agentRuntime = resolveAgentRuntime(parsed.data.model);
    const model = agentRuntime.model;
    const system = buildSystemPrompt();
    const maxSteps = FREE_MAX_STEPS;

    const encoder = new TextEncoder();
    const stream = new ReadableStream<Uint8Array>({
      async start(controller) {
        let closed = false;
        const send = (event: AgentStreamEvent) => {
          if (closed) return;
          try {
            controller.enqueue(encoder.encode(`data: ${JSON.stringify(event)}\n\n`));
          } catch {
            closed = true;
          }
        };

        const totals: TokenUsage = { inputTokens: 0, outputTokens: 0 };
        let totalCostUsd = 0;
        let totalCredits = 0;
        let lastStep = 0;

        send({
          type: 'meta',
          demoMode: agentRuntime.demoMode,
          model: model.id,
          provider: agentRuntime.provider.id,
          maxSteps,
        });

        try {
          for await (const event of runAgentLoop({
            provider: agentRuntime.provider,
            model,
            system,
            messages: messages.map((m) =>
              m.role === 'assistant'
                ? ({ role: 'assistant', content: m.content } as const)
                : ({ role: 'user', content: m.content } as const),
            ),
            tools: TOOLS,
            toolContext: {} as ToolContext,
            maxSteps,
            maxOutputTokens: model.maxOutputTokens,
            signal: request.signal,
            onUsage: ({ step, usage }) => {
              const costUsd = calculateCostUsd(model, usage);
              const creditsDeducted = calculateCreditsForUsage(model, usage);
              totals.inputTokens += usage.inputTokens;
              totals.outputTokens += usage.outputTokens;
              totalCostUsd += costUsd;
              totalCredits += creditsDeducted;
              lastStep = step;

              // `usage` is also forwarded by the loop; this handler only tracks totals.
              void step;
            },
          })) {
            switch (event.type) {
              case 'step':
                send({ type: 'step', step: event.step });
                break;
              case 'text_delta':
                send({ type: 'text_delta', step: event.step, text: event.text });
                break;
              case 'tool_call':
                send({ type: 'tool_call', step: event.step, id: event.id, name: event.name, arguments: event.arguments });
                break;
              case 'tool_result':
                send({
                  type: 'tool_result',
                  step: event.step,
                  id: event.id,
                  name: event.name,
                  content: event.content,
                  isError: event.isError,
                  durationMs: event.durationMs,
                });
                break;
              case 'usage': {
                const costUsd = calculateCostUsd(model, event.usage);
                const creditsDeducted = calculateCreditsForUsage(model, event.usage);
                send({
                  type: 'usage',
                  step: event.step,
                  inputTokens: event.usage.inputTokens,
                  outputTokens: event.usage.outputTokens,
                  costUsd,
                  creditsDeducted,
                });
                break;
              }
              case 'error':
                send({ type: 'error', message: event.message, code: event.code });
                break;
              case 'done':
                send({
                  type: 'done',
                  steps: event.steps,
                  inputTokens: totals.inputTokens,
                  outputTokens: totals.outputTokens,
                  costUsd: Math.round(totalCostUsd * 1e8) / 1e8,
                  creditsDeducted: totalCredits,
                  stopReason: event.stopReason,
                });
                break;
              default:
                break;
            }
          }
        } catch (error) {
          console.error('[chat] stream failed', error);
          send({
            type: 'error',
            message: 'The agent run stopped unexpectedly. Please try again.',
            code: 'internal_error',
          });
          send({
            type: 'done',
            steps: lastStep,
            inputTokens: totals.inputTokens,
            outputTokens: totals.outputTokens,
            costUsd: Math.round(totalCostUsd * 1e8) / 1e8,
            creditsDeducted: totalCredits,
            stopReason: 'error',
          });
        } finally {
          closed = true;
          try {
            controller.close();
          } catch {
            // already closed
          }
        }
      },
    });

    return new Response(stream, {
      headers: {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      },
    });
  } catch (error) {
    console.error('[chat] request failed', error);
    return NextResponse.json({ code: 'agent_error', message: 'Could not start the agent run.' }, { status: 500 });
  }
}
