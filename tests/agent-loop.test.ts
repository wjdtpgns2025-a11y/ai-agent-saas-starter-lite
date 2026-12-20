import { describe, expect, it } from 'vitest';
import { runAgentLoop, type AgentLoopEvent } from '@/lib/agent/loop';
import { getModel } from '@/lib/agent/models';
import { createSimulatedProvider } from '@/lib/agent/providers/simulated';
import { TOOLS, type ToolContext } from '@/lib/agent/tools';
import type { ProviderAdapter } from '@/lib/agent/types';

const simulatedModel = getModel('simulated-agent');
const toolContext: ToolContext = {};

async function collect(gen: AsyncGenerator<AgentLoopEvent>): Promise<AgentLoopEvent[]> {
  const events: AgentLoopEvent[] = [];
  for await (const event of gen) events.push(event);
  return events;
}

describe('agent loop with the simulated provider', () => {
  it('calls the calculator tool, feeds the result back, and finishes with the answer', async () => {
    const usageCalls: Array<{ step: number; inputTokens: number; outputTokens: number }> = [];

    const events = await collect(
      runAgentLoop({
        provider: createSimulatedProvider({ delayMs: 0 }),
        model: simulatedModel,
        system: 'You are a test agent.',
        messages: [{ role: 'user', content: 'What is 149 * 23?' }],
        tools: TOOLS,
        toolContext,
        maxSteps: 4,
        maxOutputTokens: 512,
        onUsage: ({ step, usage }) => {
          usageCalls.push({ step, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens });
        },
      }),
    );

    const toolCall = events.find((e) => e.type === 'tool_call');
    expect(toolCall).toBeDefined();
    if (toolCall?.type === 'tool_call') {
      expect(toolCall.name).toBe('calculator');
      expect(JSON.parse(toolCall.arguments)).toEqual({ expression: '149 * 23' });
    }

    const toolResult = events.find((e) => e.type === 'tool_result');
    expect(toolResult).toBeDefined();
    if (toolResult?.type === 'tool_result') {
      expect(toolResult.isError).toBe(false);
      expect(JSON.parse(toolResult.content)).toEqual({ expression: '149 * 23', result: 3427 });
    }

    const text = events
      .filter((e): e is Extract<AgentLoopEvent, { type: 'text_delta' }> => e.type === 'text_delta')
      .map((e) => e.text)
      .join('');
    expect(text).toContain('3,427');

    // Two inference steps (tool request + final answer), each metered.
    expect(usageCalls).toHaveLength(2);
    expect(usageCalls[0].step).toBe(1);
    expect(usageCalls[1].step).toBe(2);
    expect(usageCalls.every((u) => u.inputTokens > 0 && u.outputTokens > 0)).toBe(true);
    expect(events.filter((e) => e.type === 'usage')).toHaveLength(2);

    const done = events[events.length - 1];
    expect(done).toMatchObject({ type: 'done', steps: 2, stopReason: 'end_turn' });
    if (done.type === 'done') {
      expect(done.usage.inputTokens).toBe(usageCalls[0].inputTokens + usageCalls[1].inputTokens);
      expect(done.usage.outputTokens).toBe(usageCalls[0].outputTokens + usageCalls[1].outputTokens);
    }
  });

  it('answers non-math prompts with a helpful text reply and no tool call', async () => {
    const events = await collect(
      runAgentLoop({
        provider: createSimulatedProvider({ delayMs: 0 }),
        model: simulatedModel,
        system: 'You are a test agent.',
        messages: [{ role: 'user', content: 'Hello!' }],
        tools: TOOLS,
        toolContext,
        maxSteps: 4,
        maxOutputTokens: 512,
      }),
    );

    expect(events.find((e) => e.type === 'tool_call')).toBeUndefined();
    const text = events
      .filter((e): e is Extract<AgentLoopEvent, { type: 'text_delta' }> => e.type === 'text_delta')
      .map((e) => e.text)
      .join('');
    expect(text).toContain('Demo Simulation Mode');
    expect(events[events.length - 1]).toMatchObject({ type: 'done', steps: 1, stopReason: 'end_turn' });
  });

  it('stops with max_steps when the model keeps requesting tools', async () => {
    const endlessProvider: ProviderAdapter = {
      id: 'simulated',
      async *stream() {
        yield { type: 'tool_call', id: 'call_x', name: 'calculator', arguments: '{"expression":"1+1"}' };
        yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } };
        yield { type: 'done', stopReason: 'tool_use' };
      },
    };

    let usageCalls = 0;
    const events = await collect(
      runAgentLoop({
        provider: endlessProvider,
        model: simulatedModel,
        system: 'x',
        messages: [{ role: 'user', content: 'loop forever' }],
        tools: TOOLS,
        toolContext,
        maxSteps: 2,
        maxOutputTokens: 128,
        onUsage: () => {
          usageCalls += 1;
        },
      }),
    );

    expect(usageCalls).toBe(2);
    expect(events[events.length - 1]).toMatchObject({ type: 'done', steps: 2, stopReason: 'max_steps' });
  });

  it('reports unknown tools as tool errors without crashing', async () => {
    const badToolProvider: ProviderAdapter = {
      id: 'simulated',
      async *stream(request) {
        const last = request.messages[request.messages.length - 1];
        if (last.role !== 'tool') {
          yield { type: 'tool_call', id: 'call_bad', name: 'does_not_exist', arguments: '{}' };
          yield { type: 'usage', usage: { inputTokens: 10, outputTokens: 5 } };
          yield { type: 'done', stopReason: 'tool_use' };
        } else {
          yield { type: 'text_delta', text: 'Sorry, that tool is unavailable.' };
          yield { type: 'usage', usage: { inputTokens: 12, outputTokens: 8 } };
          yield { type: 'done', stopReason: 'end_turn' };
        }
      },
    };

    const events = await collect(
      runAgentLoop({
        provider: badToolProvider,
        model: simulatedModel,
        system: 'x',
        messages: [{ role: 'user', content: 'hi' }],
        tools: TOOLS,
        toolContext,
        maxSteps: 3,
        maxOutputTokens: 128,
      }),
    );

    const toolResult = events.find((e) => e.type === 'tool_result');
    expect(toolResult).toMatchObject({ type: 'tool_result', name: 'does_not_exist', isError: true });
    expect(events[events.length - 1]).toMatchObject({ type: 'done', stopReason: 'end_turn' });
  });

  it('emits an error event and a done(error) when the provider fails', async () => {
    const failingProvider: ProviderAdapter = {
      id: 'openai',
      // eslint-disable-next-line require-yield
      async *stream() {
        throw new Error('Invalid API key');
      },
    };

    const events = await collect(
      runAgentLoop({
        provider: failingProvider,
        model: simulatedModel,
        system: 'x',
        messages: [{ role: 'user', content: 'hi' }],
        tools: TOOLS,
        toolContext,
        maxSteps: 3,
        maxOutputTokens: 128,
      }),
    );

    expect(events.find((e) => e.type === 'error')).toMatchObject({ type: 'error', message: 'Invalid API key' });
    expect(events[events.length - 1]).toMatchObject({ type: 'done', stopReason: 'error', steps: 0 });
  });

  it('honours a pre-aborted signal', async () => {
    const controller = new AbortController();
    controller.abort();
    const events = await collect(
      runAgentLoop({
        provider: createSimulatedProvider({ delayMs: 0 }),
        model: simulatedModel,
        system: 'x',
        messages: [{ role: 'user', content: 'hello' }],
        tools: TOOLS,
        toolContext,
        maxSteps: 3,
        maxOutputTokens: 128,
        signal: controller.signal,
      }),
    );
    expect(events).toEqual([{ type: 'done', steps: 0, usage: { inputTokens: 0, outputTokens: 0 }, stopReason: 'aborted' }]);
  });
});
