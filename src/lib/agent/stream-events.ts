/**
 * SSE event contract between /api/chat (server) and the playground (client).
 * Every line is `data: <JSON event>\n\n`.
 */

export interface MetaStreamEvent {
  type: 'meta';
  demoMode: boolean;
  model: string;
  provider: string;
  maxSteps: number;
}

export interface StepStreamEvent {
  type: 'step';
  step: number;
}

export interface TextDeltaStreamEvent {
  type: 'text_delta';
  step: number;
  text: string;
}

export interface ToolCallStreamEvent {
  type: 'tool_call';
  step: number;
  id: string;
  name: string;
  arguments: string;
}

export interface ToolResultStreamEvent {
  type: 'tool_result';
  step: number;
  id: string;
  name: string;
  content: string;
  isError: boolean;
  durationMs: number;
}

export interface UsageStreamEvent {
  type: 'usage';
  step: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  creditsDeducted: number;
}

export interface DoneStreamEvent {
  type: 'done';
  steps: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  creditsDeducted: number;
  stopReason: string;
}

export interface ErrorStreamEvent {
  type: 'error';
  message: string;
  code: string;
}

export type AgentStreamEvent =
  | MetaStreamEvent
  | StepStreamEvent
  | TextDeltaStreamEvent
  | ToolCallStreamEvent
  | ToolResultStreamEvent
  | UsageStreamEvent
  | DoneStreamEvent
  | ErrorStreamEvent;
