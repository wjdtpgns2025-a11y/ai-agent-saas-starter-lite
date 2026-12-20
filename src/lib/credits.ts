import type { ModelSpec } from '@/lib/agent/models';

/**
 * Pure credit math for the Lite edition — no database, no server state.
 *
 * Economics (same model as Pro):
 *   1 credit = $0.005 of model usage at list price (CREDITS_PER_USD = 200).
 *   Every successful inference step costs at least 1 credit.
 *
 * In the Lite demo the wallet lives in the browser (localStorage): the
 * playground estimates a request before sending it, then deducts the credits
 * reported by the streaming API after each step. Replace `WalletState` with a
 * database row when you build the real thing.
 */

export const CREDITS_PER_USD = 200;
export const MIN_CREDITS_PER_REQUEST = 1;
export const FREE_MONTHLY_GRANT = 100;
export const FREE_MAX_STEPS = 4;
export const PREFLIGHT_OUTPUT_TOKENS = 512;

export interface TokenUsage {
  inputTokens: number;
  outputTokens: number;
}

export interface WalletState {
  /** ISO timestamps of the current UTC calendar-month period. */
  periodStart: string;
  periodEnd: string;
  monthlyUsed: number;
}

export interface CreditSnapshot {
  monthlyGrant: number;
  monthlyUsed: number;
  remaining: number;
  /** 0-100, share of the monthly allowance already used. */
  percentUsed: number;
}

export interface CreditGateResult {
  allowed: boolean;
  code: 'ok' | 'limit_reached' | 'insufficient_credits';
  snapshot: CreditSnapshot;
  requiredCredits: number;
  shortfall: number;
  upgradeRequired: boolean;
  message: string;
}

export interface CreditDeduction {
  wallet: WalletState;
  deducted: number;
  shortfall: number;
  snapshot: CreditSnapshot;
}

function roundUsd(value: number): number {
  return Math.round(value * 1e8) / 1e8;
}

/** USD cost of one inference step at list price. */
export function calculateCostUsd(model: Pick<ModelSpec, 'inputUsdPer1M' | 'outputUsdPer1M'>, usage: TokenUsage): number {
  const inputTokens = Math.max(0, usage.inputTokens || 0);
  const outputTokens = Math.max(0, usage.outputTokens || 0);
  const cost = (inputTokens * model.inputUsdPer1M + outputTokens * model.outputUsdPer1M) / 1_000_000;
  return roundUsd(cost);
}

/** Convert a USD cost into whole credits (minimum 1 credit for any non-zero cost). */
export function costToCredits(costUsd: number): number {
  if (!Number.isFinite(costUsd) || costUsd <= 0) return 0;
  return Math.max(MIN_CREDITS_PER_REQUEST, Math.ceil(costUsd * CREDITS_PER_USD));
}

/** Credits charged for one inference step. */
export function calculateCreditsForUsage(
  model: Pick<ModelSpec, 'inputUsdPer1M' | 'outputUsdPer1M'>,
  usage: TokenUsage,
): number {
  return costToCredits(calculateCostUsd(model, usage));
}

/** Rough token estimate (~4 characters per token) for pre-flight gating. */
export function estimateTokens(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

export interface EstimateRequestInput {
  model: Pick<ModelSpec, 'inputUsdPer1M' | 'outputUsdPer1M'>;
  system: string;
  messages: Array<{ role: string; content: string }>;
  tools?: unknown;
  /** Max output tokens the model may produce; capped for the pre-flight estimate. */
  maxOutputTokens: number;
}

export interface RequestEstimate {
  estimatedInputTokens: number;
  estimatedOutputTokens: number;
  estimatedCostUsd: number;
  estimatedCredits: number;
}

/** Pre-flight estimate of what a run should cost (output capped so light wallets aren't blocked). */
export function estimateRequestCredits(params: EstimateRequestInput): RequestEstimate {
  const conversationTokens = params.messages.reduce((sum, m) => sum + estimateTokens(m.content) + 4, 0);
  const toolTokens = params.tools ? estimateTokens(JSON.stringify(params.tools)) : 0;
  const estimatedInputTokens = estimateTokens(params.system) + conversationTokens + toolTokens;
  const estimatedOutputTokens = Math.min(params.maxOutputTokens, PREFLIGHT_OUTPUT_TOKENS);
  const estimatedCostUsd = calculateCostUsd(params.model, {
    inputTokens: estimatedInputTokens,
    outputTokens: estimatedOutputTokens,
  });
  return {
    estimatedInputTokens,
    estimatedOutputTokens,
    estimatedCostUsd,
    estimatedCredits: Math.max(MIN_CREDITS_PER_REQUEST, costToCredits(estimatedCostUsd)),
  };
}

/** UTC calendar-month period used for the free monthly allowance. */
export function getMonthlyPeriod(now: Date = new Date()): { start: Date; end: Date } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
  const end = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 0, 0, 0, 0));
  return { start, end };
}

/** Fresh wallet for a new browser (or after a period reset). */
export function createWallet(now: Date = new Date()): WalletState {
  const { start, end } = getMonthlyPeriod(now);
  return { periodStart: start.toISOString(), periodEnd: end.toISOString(), monthlyUsed: 0 };
}

/** Roll the wallet over to a fresh allowance when its period has ended. */
export function ensureActivePeriod(wallet: WalletState, now: Date = new Date()): WalletState & { rolled: boolean } {
  const periodEnd = new Date(wallet.periodEnd);
  if (Number.isFinite(periodEnd.getTime()) && now.getTime() < periodEnd.getTime()) {
    return { ...wallet, monthlyUsed: Math.max(0, wallet.monthlyUsed || 0), rolled: false };
  }
  const period = getMonthlyPeriod(now);
  return {
    periodStart: period.start.toISOString(),
    periodEnd: period.end.toISOString(),
    monthlyUsed: 0,
    rolled: true,
  };
}

/** Tolerantly read a wallet persisted in localStorage; falls back to a fresh one. */
export function normalizeWallet(raw: unknown, now: Date = new Date()): WalletState {
  if (!raw || typeof raw !== 'object') return createWallet(now);
  const record = raw as Record<string, unknown>;
  const monthlyUsed = typeof record.monthlyUsed === 'number' && Number.isFinite(record.monthlyUsed) ? Math.max(0, record.monthlyUsed) : 0;
  const periodStart = typeof record.periodStart === 'string' ? record.periodStart : '';
  const periodEnd = typeof record.periodEnd === 'string' ? record.periodEnd : '';
  if (!periodStart || !periodEnd || !Number.isFinite(new Date(periodEnd).getTime())) return createWallet(now);
  return ensureActivePeriod({ periodStart, periodEnd, monthlyUsed }, now);
}

export function getCreditSnapshot(wallet: Pick<WalletState, 'monthlyUsed'>): CreditSnapshot {
  const monthlyUsed = Math.max(0, wallet.monthlyUsed || 0);
  const remaining = Math.max(0, FREE_MONTHLY_GRANT - monthlyUsed);
  return {
    monthlyGrant: FREE_MONTHLY_GRANT,
    monthlyUsed,
    remaining,
    percentUsed: Math.min(100, Math.round((monthlyUsed / FREE_MONTHLY_GRANT) * 100)),
  };
}

/**
 * Basic pre-flight quota gate. Blocks when the wallet is empty or cannot cover
 * the estimated credits, and tells the UI to show the "Upgrade to Pro" prompt.
 */
export function evaluateCreditGate(wallet: Pick<WalletState, 'monthlyUsed'>, estimatedCredits: number): CreditGateResult {
  const snapshot = getCreditSnapshot(wallet);
  const requiredCredits = Math.max(MIN_CREDITS_PER_REQUEST, Math.ceil(estimatedCredits || 0));

  if (snapshot.remaining <= 0) {
    return {
      allowed: false,
      code: 'limit_reached',
      snapshot,
      requiredCredits,
      shortfall: requiredCredits,
      upgradeRequired: true,
      message: `You've used all ${FREE_MONTHLY_GRANT} demo credits for this month. Upgrade to Pro for the full metering, auth and Polar billing stack.`,
    };
  }

  if (snapshot.remaining < requiredCredits) {
    return {
      allowed: false,
      code: 'insufficient_credits',
      snapshot,
      requiredCredits,
      shortfall: requiredCredits - snapshot.remaining,
      upgradeRequired: true,
      message: `This request needs about ${requiredCredits} credits but only ${snapshot.remaining} are left. Upgrade to Pro or reset the demo wallet.`,
    };
  }

  return {
    allowed: true,
    code: 'ok',
    snapshot,
    requiredCredits,
    shortfall: 0,
    upgradeRequired: false,
    message: 'OK',
  };
}

/** Deduct credits from the demo wallet. Never goes negative; any remainder is a shortfall. */
export function applyCreditDeduction(wallet: WalletState, credits: number, now: Date = new Date()): CreditDeduction {
  const active = ensureActivePeriod(wallet, now);
  const charge = Math.max(0, Math.ceil(credits || 0));
  const available = Math.max(0, FREE_MONTHLY_GRANT - active.monthlyUsed);
  const deducted = Math.min(charge, available);
  const next: WalletState = { ...active, monthlyUsed: active.monthlyUsed + deducted };
  return {
    wallet: next,
    deducted,
    shortfall: charge - deducted,
    snapshot: getCreditSnapshot(next),
  };
}
