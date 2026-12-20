import { hasOpenAiKey, isAiDemoMode } from '@/lib/config';
import { getModel, SIMULATED_MODEL_ID, type ModelSpec } from '../models';
import type { ProviderAdapter } from '../types';
import { createOpenAiProvider } from './openai';
import { createSimulatedProvider } from './simulated';

export interface ResolvedRuntime {
  provider: ProviderAdapter;
  model: ModelSpec;
  /** True when the simulated provider will be used instead of a live model. */
  demoMode: boolean;
  reason?: 'no_api_key' | 'forced_demo' | 'missing_provider_key' | 'unknown_model';
}

/**
 * Pick the provider implementation for a requested model id.
 * Falls back to the Demo Simulator whenever the OpenAI key is missing, so the
 * app stays fully functional with an empty .env file.
 */
export function resolveAgentRuntime(requestedModelId: string | null | undefined): ResolvedRuntime {
  if (isAiDemoMode()) {
    const forced = process.env.AI_DEMO_MODE === 'true';
    return {
      provider: createSimulatedProvider(),
      model: getModel(SIMULATED_MODEL_ID),
      demoMode: true,
      reason: forced ? 'forced_demo' : 'no_api_key',
    };
  }

  const requested = getModel(requestedModelId || SIMULATED_MODEL_ID);

  if (requested.provider === 'openai') {
    if (hasOpenAiKey()) {
      return { provider: createOpenAiProvider(process.env.OPENAI_API_KEY!.trim()), model: requested, demoMode: false };
    }
    return { provider: createSimulatedProvider(), model: getModel(SIMULATED_MODEL_ID), demoMode: true, reason: 'missing_provider_key' };
  }

  return { provider: createSimulatedProvider(), model: getModel(SIMULATED_MODEL_ID), demoMode: true, reason: 'unknown_model' };
}

export { createOpenAiProvider, createSimulatedProvider };
