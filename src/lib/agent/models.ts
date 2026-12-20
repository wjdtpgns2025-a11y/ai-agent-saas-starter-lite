/**
 * Model catalogue for the Lite edition (OpenAI + built-in simulator).
 *
 * Prices are the providers' public list prices in USD per 1M tokens.
 * `estimated_cost` and `credits_deducted` are derived from these numbers.
 * Anthropic (Claude) and premium model tiers are part of the Pro edition.
 */

export type ProviderId = 'openai' | 'simulated';
export type ModelTier = 'economy' | 'premium';

export interface ModelSpec {
  id: string;
  provider: ProviderId;
  /** Model name sent to the provider API. */
  providerModel: string;
  label: string;
  description: string;
  inputUsdPer1M: number;
  outputUsdPer1M: number;
  contextWindow: number;
  tier: ModelTier;
  /** Max output tokens per inference step. */
  maxOutputTokens: number;
}

export const SIMULATED_MODEL_ID = 'simulated-agent';

export const MODELS: Record<string, ModelSpec> = {
  'gpt-4o-mini': {
    id: 'gpt-4o-mini',
    provider: 'openai',
    providerModel: 'gpt-4o-mini',
    label: 'GPT-4o mini',
    description: 'Fast & cheap — great default for support bots and research agents.',
    inputUsdPer1M: 0.15,
    outputUsdPer1M: 0.6,
    contextWindow: 128_000,
    tier: 'economy',
    maxOutputTokens: 1024,
  },
  'gpt-4o': {
    id: 'gpt-4o',
    provider: 'openai',
    providerModel: 'gpt-4o',
    label: 'GPT-4o',
    description: 'Flagship OpenAI model for complex reasoning and tool use.',
    inputUsdPer1M: 2.5,
    outputUsdPer1M: 10,
    contextWindow: 128_000,
    tier: 'premium',
    maxOutputTokens: 1536,
  },
  [SIMULATED_MODEL_ID]: {
    id: SIMULATED_MODEL_ID,
    provider: 'simulated',
    providerModel: SIMULATED_MODEL_ID,
    label: 'Agent Simulator (Demo)',
    description: 'Demo Simulation Mode — no API key needed. Streams a scripted agent with a real calculator tool call and credit metering.',
    // Priced like GPT-4o mini so demo usage looks realistic in the credit meter.
    inputUsdPer1M: 0.15,
    outputUsdPer1M: 0.6,
    contextWindow: 32_000,
    tier: 'economy',
    maxOutputTokens: 1024,
  },
};

export const MODEL_LIST: ModelSpec[] = Object.values(MODELS);

export function getModel(modelId: string | undefined | null): ModelSpec {
  return (modelId && MODELS[modelId]) || MODELS[SIMULATED_MODEL_ID];
}

export function isKnownModel(modelId: string | undefined | null): boolean {
  return Boolean(modelId && MODELS[modelId]);
}
