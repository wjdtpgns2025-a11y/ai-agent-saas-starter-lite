import { estimateTokens, FREE_MAX_STEPS } from '@/lib/credits';
import { getAppName, hasOpenAiKey, isAiDemoMode } from '@/lib/config';
import { MODEL_LIST, SIMULATED_MODEL_ID } from './models';
import type { AgentMessage } from './types';

export interface ClientMessage {
  role: 'user' | 'assistant';
  content: string;
}

export function toAgentMessages(messages: ClientMessage[]): AgentMessage[] {
  return messages.map((message) =>
    message.role === 'assistant'
      ? { role: 'assistant' as const, content: message.content }
      : { role: 'user' as const, content: message.content },
  );
}

/**
 * System prompt for the Lite agent. Edit freely — the current date is injected
 * so time-related questions have context.
 */
export function buildSystemPrompt(now: Date = new Date()): string {
  const appName = getAppName();
  return [
    `You are the ${appName} AI agent — a helpful, concise assistant embedded in a SaaS demo.`,
    `Current date (UTC): ${now.toUTCString()}.`,
    '',
    'You can call the `calculator` tool for any arithmetic — never compute math in your head.',
    '',
    'Guidelines:',
    '- Use the calculator tool whenever the user asks for a calculation.',
    '- Answer in the same language the user writes in.',
    '- Format answers with short Markdown: bold key numbers, code blocks for code, bullet lists for steps.',
    '- Keep answers focused — a few sentences or a short list unless the user asks for depth.',
  ].join('\n');
}

export interface ModelOption {
  id: string;
  label: string;
  provider: 'openai';
  tier: 'economy' | 'premium';
  description: string;
  /** True when the provider API key is configured and the model can run live. */
  available: boolean;
  priceLabel: string;
}

export interface PlaygroundConfig {
  aiDemoMode: boolean;
  simulatedModelId: string;
  maxSteps: number;
  models: ModelOption[];
  hasOpenAiKey: boolean;
}

/** Server-side config handed to the playground client component. */
export function getPlaygroundConfig(): PlaygroundConfig {
  const demo = isAiDemoMode();
  const openai = hasOpenAiKey();

  const models: ModelOption[] = MODEL_LIST.filter((model) => model.provider !== 'simulated').map((model) => ({
    id: model.id,
    label: model.label,
    provider: 'openai',
    tier: model.tier,
    description: model.description,
    available: !demo && openai,
    priceLabel: `$${model.inputUsdPer1M} in / $${model.outputUsdPer1M} out per 1M tokens`,
  }));

  return {
    aiDemoMode: demo,
    simulatedModelId: SIMULATED_MODEL_ID,
    maxSteps: FREE_MAX_STEPS,
    models,
    hasOpenAiKey: openai,
  };
}

/** Rough count of the tokens a prompt uses — handy for previews. */
export function promptTokenEstimate(system: string, messages: ClientMessage[]): number {
  return estimateTokens(system) + messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);
}
