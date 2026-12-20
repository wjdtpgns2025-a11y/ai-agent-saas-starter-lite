import type { AgentMessage, ProviderAdapter, ProviderStopReason, ProviderStreamEvent, TokenUsage } from '../types';
import { ProviderError } from '../types';

/**
 * OpenAI Chat Completions adapter (streaming + tool calling), implemented with
 * plain fetch so there is no SDK lock-in. Any OpenAI-compatible endpoint works
 * by changing OPENAI_BASE_URL.
 */

const DEFAULT_BASE_URL = 'https://api.openai.com/v1';

interface OpenAiToolCallDelta {
  index?: number;
  id?: string;
  function?: { name?: string; arguments?: string };
}

interface OpenAiChunk {
  choices?: Array<{
    delta?: { content?: string | null; tool_calls?: OpenAiToolCallDelta[] };
    finish_reason?: string | null;
  }>;
  usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
  error?: { message?: string };
}

export function toOpenAiMessages(system: string, messages: AgentMessage[]): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (system) out.push({ role: 'system', content: system });
  for (const message of messages) {
    if (message.role === 'system') {
      out.push({ role: 'system', content: message.content });
    } else if (message.role === 'user') {
      out.push({ role: 'user', content: message.content });
    } else if (message.role === 'assistant') {
      if (message.toolCalls?.length) {
        out.push({
          role: 'assistant',
          content: message.content || null,
          tool_calls: message.toolCalls.map((call) => ({
            id: call.id,
            type: 'function',
            function: { name: call.name, arguments: call.arguments },
          })),
        });
      } else {
        out.push({ role: 'assistant', content: message.content });
      }
    } else {
      out.push({ role: 'tool', tool_call_id: message.toolCallId, content: message.content });
    }
  }
  return out;
}

function extractErrorMessage(bodyText: string): string {
  try {
    const parsed = JSON.parse(bodyText) as { error?: { message?: string } };
    return parsed.error?.message ?? bodyText.slice(0, 300);
  } catch {
    return bodyText.slice(0, 300);
  }
}

export function createOpenAiProvider(apiKey: string, baseUrl = process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL): ProviderAdapter {
  return {
    id: 'openai',
    async *stream(request): AsyncGenerator<ProviderStreamEvent, void, void> {
      const body: Record<string, unknown> = {
        model: request.model.providerModel,
        stream: true,
        stream_options: { include_usage: true },
        max_completion_tokens: request.maxOutputTokens,
        messages: toOpenAiMessages(request.system, request.messages),
      };
      if (request.tools.length > 0) {
        body.tools = request.tools.map((tool) => ({
          type: 'function',
          function: { name: tool.name, description: tool.description, parameters: tool.parameters },
        }));
        body.tool_choice = 'auto';
      }

      let response: Response;
      try {
        response = await fetch(`${baseUrl.replace(/\/+$/, '')}/chat/completions`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${apiKey}`,
            'Content-Type': 'application/json',
            Accept: 'text/event-stream',
          },
          body: JSON.stringify(body),
          signal: request.signal,
        });
      } catch (error) {
        if ((error as Error).name === 'AbortError') throw error;
        throw new ProviderError(`Could not reach OpenAI: ${(error as Error).message}`, { code: 'network_error' });
      }

      if (!response.ok || !response.body) {
        const text = await response.text().catch(() => '');
        throw new ProviderError(`OpenAI API error (${response.status}): ${extractErrorMessage(text)}`, {
          status: response.status,
        });
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let usage: TokenUsage | null = null;
      let finishReason: string | null = null;
      const toolAccumulator = new Map<number, { id: string; name: string; arguments: string }>();

      try {
        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const rawEvent = buffer.slice(0, boundary);
            buffer = buffer.slice(boundary + 2);

            for (const line of rawEvent.split('\n')) {
              const trimmed = line.trim();
              if (!trimmed.startsWith('data:')) continue;
              const payload = trimmed.slice(5).trim();
              if (!payload || payload === '[DONE]') continue;

              let chunk: OpenAiChunk;
              try {
                chunk = JSON.parse(payload) as OpenAiChunk;
              } catch {
                continue;
              }

              if (chunk.error) {
                throw new ProviderError(`OpenAI stream error: ${chunk.error.message ?? 'unknown'}`);
              }

              const choice = chunk.choices?.[0];
              if (choice?.delta) {
                const delta = choice.delta;
                if (typeof delta.content === 'string' && delta.content.length > 0) {
                  yield { type: 'text_delta', text: delta.content };
                }
                if (Array.isArray(delta.tool_calls)) {
                  for (const tc of delta.tool_calls) {
                    const index = typeof tc.index === 'number' ? tc.index : 0;
                    const acc = toolAccumulator.get(index) ?? { id: '', name: '', arguments: '' };
                    if (tc.id) acc.id = tc.id;
                    if (tc.function?.name) acc.name += tc.function.name;
                    if (typeof tc.function?.arguments === 'string') acc.arguments += tc.function.arguments;
                    toolAccumulator.set(index, acc);
                  }
                }
              }
              if (choice?.finish_reason) finishReason = choice.finish_reason;
              if (chunk.usage) {
                usage = {
                  inputTokens: chunk.usage.prompt_tokens ?? 0,
                  outputTokens: chunk.usage.completion_tokens ?? 0,
                };
              }
            }
            boundary = buffer.indexOf('\n\n');
          }
        }
      } finally {
        reader.releaseLock();
      }

      const toolCalls = Array.from(toolAccumulator.entries())
        .sort(([a], [b]) => a - b)
        .map(([, acc], index) => ({
          id: acc.id || `call_${Date.now()}_${index}`,
          name: acc.name,
          arguments: acc.arguments || '{}',
        }))
        .filter((call) => call.name.length > 0);

      for (const call of toolCalls) {
        yield { type: 'tool_call', id: call.id, name: call.name, arguments: call.arguments };
      }
      if (usage) yield { type: 'usage', usage };

      const stopReason: ProviderStopReason =
        toolCalls.length > 0 || finishReason === 'tool_calls'
          ? 'tool_use'
          : finishReason === 'length'
            ? 'max_tokens'
            : 'end_turn';
      yield { type: 'done', stopReason };
    },
  };
}
