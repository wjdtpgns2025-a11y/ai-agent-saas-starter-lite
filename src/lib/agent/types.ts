import type { ModelSpec } from './models';

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface ProviderToolCall {
  id: string;
  name: string;
  /** Raw JSON string of the tool arguments (as produced by the model). */
  arguments: string;
}

export type AgentMessage =
  | { role: 'system'; content: string }
  | { role: 'user'; content: string }
  | { role: 'assistant'; content: string; toolCalls?: ProviderToolCall[] }
  | { role: 'tool'; toolCallId: string; name: string; content: string };

export interface ProviderToolSpec {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
}

export interface ProviderRequest {
  model: ModelSpec;
  system: string;
  messages: AgentMessage[];
  tools: ProviderToolSpec[];
  maxOutputTokens: number;
  signal?: AbortSignal;
}

export type ProviderStopReason = 'end_turn' | 'tool_use' | 'max_tokens' | 'error';

export type ProviderStreamEvent =
  | { type: 'text_delta'; text: string }
  | { type: 'tool_call'; id: string; name: string; arguments: string }
  | { type: 'usage'; usage: TokenUsage }
  | { type: 'done'; stopReason: ProviderStopReason };

export interface ProviderAdapter {
  readonly id: 'openai' | 'anthropic' | 'simulated';
  stream(request: ProviderRequest): AsyncGenerator<ProviderStreamEvent, void, void>;
}

export class ProviderError extends Error {
  status?: number;
  code?: string;

  constructor(message: string, options: { status?: number; code?: string } = {}) {
    super(message);
    this.name = 'ProviderError';
    this.status = options.status;
    this.code = options.code;
  }
}

export interface ToolRunResult {
  content: string;
  isError: boolean;
  durationMs: number;
}

export function isAbortError(error: unknown): boolean {
  if (!error) return false;
  const e = error as { name?: string; code?: string };
  return e.name === 'AbortError' || e.code === 'ABORT_ERR';
}
