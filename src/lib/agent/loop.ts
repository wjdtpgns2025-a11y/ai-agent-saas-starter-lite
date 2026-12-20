import { estimateTokens } from '@/lib/credits';
import { executeToolSafely, getToolByName, parseToolArguments, type AgentTool, type ToolContext } from './tools';
import type { ModelSpec } from './models';
import {
  isAbortError,
  ProviderError,
  type AgentMessage,
  type ProviderAdapter,
  type ProviderStopReason,
  type ProviderToolCall,
  type TokenUsage,
  type ToolRunResult,
} from './types';

export type AgentLoopStopReason = 'end_turn' | 'max_steps' | 'max_tokens' | 'error' | 'aborted';

export type AgentLoopEvent =
  | { type: 'step'; step: number }
  | { type: 'text_delta'; step: number; text: string }
  | { type: 'tool_call'; step: number; id: string; name: string; arguments: string }
  | { type: 'tool_result'; step: number; id: string; name: string; content: string; isError: boolean; durationMs: number }
  | { type: 'usage'; step: number; usage: TokenUsage; latencyMs: number }
  | { type: 'done'; steps: number; usage: TokenUsage; stopReason: AgentLoopStopReason }
  | { type: 'error'; step: number; message: string; code: string };

export interface UsageHookInfo {
  step: number;
  usage: TokenUsage;
  latencyMs: number;
  toolCalls: number;
}

export interface RunAgentLoopOptions {
  provider: ProviderAdapter;
  model: ModelSpec;
  system: string;
  messages: AgentMessage[];
  tools: AgentTool[];
  toolContext: ToolContext;
  maxSteps: number;
  maxOutputTokens: number;
  signal?: AbortSignal;
  /** Called once per completed inference step — wire this to your credit counter. */
  onUsage?: (info: UsageHookInfo) => void | Promise<void>;
  /** Optional override of the tool executor (defaults to executeToolSafely). */
  executeTool?: (tool: AgentTool, args: Record<string, unknown>, ctx: ToolContext) => Promise<ToolRunResult>;
}

function fallbackUsage(system: string, messages: AgentMessage[], text: string, toolCalls: ProviderToolCall[]): TokenUsage {
  const promptText = `${system}${messages.map((m) => `${m.role}:${m.content}${m.role === 'assistant' && m.toolCalls ? m.toolCalls.map((c) => c.arguments).join('') : ''}`).join('\n')}`;
  const completionText = `${text}${toolCalls.map((c) => `${c.name}${c.arguments}`).join('')}`;
  return { inputTokens: estimateTokens(promptText), outputTokens: estimateTokens(completionText) };
}

/**
 * The agent loop.
 *
 * 1. Stream one provider step (text deltas + any tool calls + token usage).
 * 2. Report the step through `onUsage` (every step is billed — tool calls included).
 * 3. If the model requested tools, execute them, append results and run another
 *    step — repeating until the model answers without tools or `maxSteps` is hit.
 */
export async function* runAgentLoop(options: RunAgentLoopOptions): AsyncGenerator<AgentLoopEvent, void, void> {
  const { provider, model, system, tools, toolContext, maxSteps } = options;
  const toolMap = new Map(tools.map((tool) => [tool.name, tool]));
  const providerTools = tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters }));
  const executeTool = options.executeTool ?? executeToolSafely;

  const working: AgentMessage[] = [...options.messages];
  const totalUsage: TokenUsage = { inputTokens: 0, outputTokens: 0 };
  let completedSteps = 0;

  for (let step = 1; step <= maxSteps; step += 1) {
    if (options.signal?.aborted) {
      yield { type: 'done', steps: completedSteps, usage: totalUsage, stopReason: 'aborted' };
      return;
    }

    yield { type: 'step', step };
    const stepStartedAt = Date.now();

    let stepText = '';
    const toolCalls: ProviderToolCall[] = [];
    let stepUsage: TokenUsage | null = null;
    let providerStopReason: ProviderStopReason = 'end_turn';

    try {
      for await (const event of provider.stream({
        model,
        system,
        messages: working,
        tools: providerTools,
        maxOutputTokens: options.maxOutputTokens,
        signal: options.signal,
      })) {
        if (event.type === 'text_delta') {
          if (!event.text) continue;
          stepText += event.text;
          yield { type: 'text_delta', step, text: event.text };
        } else if (event.type === 'tool_call') {
          toolCalls.push({ id: event.id, name: event.name, arguments: event.arguments });
        } else if (event.type === 'usage') {
          stepUsage = event.usage;
        } else if (event.type === 'done') {
          providerStopReason = event.stopReason;
        }
      }
    } catch (error) {
      if (isAbortError(error) || options.signal?.aborted) {
        yield { type: 'done', steps: completedSteps, usage: totalUsage, stopReason: 'aborted' };
        return;
      }
      const message = error instanceof Error ? error.message : 'Unexpected provider error';
      const code = error instanceof ProviderError ? `provider_${error.status ?? error.code ?? 'error'}` : 'provider_error';
      yield { type: 'error', step, message, code };
      yield { type: 'done', steps: completedSteps, usage: totalUsage, stopReason: 'error' };
      return;
    }

    const latencyMs = Math.max(1, Date.now() - stepStartedAt);
    const usage: TokenUsage = stepUsage ?? fallbackUsage(system, working, stepText, toolCalls);

    totalUsage.inputTokens += usage.inputTokens;
    totalUsage.outputTokens += usage.outputTokens;
    completedSteps = step;

    if (options.onUsage) {
      await options.onUsage({ step, usage, latencyMs, toolCalls: toolCalls.length });
    }
    yield { type: 'usage', step, usage, latencyMs };

    if (toolCalls.length === 0) {
      working.push({ role: 'assistant', content: stepText });
      yield {
        type: 'done',
        steps: completedSteps,
        usage: totalUsage,
        stopReason: providerStopReason === 'max_tokens' ? 'max_tokens' : 'end_turn',
      };
      return;
    }

    working.push({ role: 'assistant', content: stepText, toolCalls });

    for (const call of toolCalls) {
      yield { type: 'tool_call', step, id: call.id, name: call.name, arguments: call.arguments };

      const tool = toolMap.get(call.name) ?? getToolByName(call.name);
      let result: ToolRunResult;

      if (!tool) {
        result = { content: `Error: unknown tool "${call.name}".`, isError: true, durationMs: 0 };
      } else {
        const parsed = parseToolArguments(call.arguments);
        if (!parsed.ok) {
          result = { content: `Error: invalid arguments for ${call.name}: ${parsed.error}`, isError: true, durationMs: 0 };
        } else {
          try {
            result = await executeTool(tool, parsed.value, toolContext);
          } catch (error) {
            result = {
              content: `Error: ${error instanceof Error ? error.message : String(error)}`,
              isError: true,
              durationMs: 0,
            };
          }
        }
      }

      yield {
        type: 'tool_result',
        step,
        id: call.id,
        name: call.name,
        content: result.content,
        isError: result.isError,
        durationMs: result.durationMs,
      };
      working.push({ role: 'tool', toolCallId: call.id, name: call.name, content: result.content });
    }

    if (step === maxSteps) {
      yield { type: 'done', steps: completedSteps, usage: totalUsage, stopReason: 'max_steps' };
      return;
    }
  }
}
