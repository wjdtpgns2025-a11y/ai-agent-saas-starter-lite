import { describe, expect, it } from 'vitest';
import {
  applyCreditDeduction,
  calculateCostUsd,
  calculateCreditsForUsage,
  costToCredits,
  createWallet,
  ensureActivePeriod,
  estimateRequestCredits,
  evaluateCreditGate,
  FREE_MONTHLY_GRANT,
  getCreditSnapshot,
  getMonthlyPeriod,
  normalizeWallet,
  CREDITS_PER_USD,
  MIN_CREDITS_PER_REQUEST,
} from '@/lib/credits';
import { getModel } from '@/lib/agent/models';

const mini = getModel('gpt-4o-mini');
const gpt4o = getModel('gpt-4o');

describe('cost & credit math', () => {
  it('computes USD cost from per-1M token prices', () => {
    // (1000 * 0.15 + 500 * 0.60) / 1,000,000 = 0.00045
    expect(calculateCostUsd(mini, { inputTokens: 1000, outputTokens: 500 })).toBeCloseTo(0.00045, 10);
    // (2000 * 2.5 + 500 * 10) / 1,000,000 = 0.01
    expect(calculateCostUsd(gpt4o, { inputTokens: 2000, outputTokens: 500 })).toBeCloseTo(0.01, 10);
    expect(calculateCostUsd(mini, { inputTokens: 0, outputTokens: 0 })).toBe(0);
  });

  it('converts cost to whole credits with a 1-credit minimum per request', () => {
    expect(CREDITS_PER_USD).toBe(200);
    expect(costToCredits(0)).toBe(0);
    expect(costToCredits(0.00045)).toBe(MIN_CREDITS_PER_REQUEST); // 0.09 → min 1
    expect(costToCredits(0.005)).toBe(1);
    expect(costToCredits(0.0051)).toBe(2);
    expect(costToCredits(0.01)).toBe(2);
  });

  it('calculates credits for a usage object', () => {
    expect(calculateCreditsForUsage(mini, { inputTokens: 1000, outputTokens: 500 })).toBe(1);
    expect(calculateCreditsForUsage(gpt4o, { inputTokens: 2000, outputTokens: 500 })).toBe(2);
  });

  it('produces a pre-flight estimate of at least one credit', () => {
    const estimate = estimateRequestCredits({
      model: mini,
      system: 'You are a helpful agent.',
      messages: [{ role: 'user', content: 'What is 149 * 23?'.repeat(20) }],
      maxOutputTokens: 1024,
    });
    expect(estimate.estimatedInputTokens).toBeGreaterThan(10);
    expect(estimate.estimatedOutputTokens).toBe(512); // capped for pre-flight
    expect(estimate.estimatedCredits).toBeGreaterThanOrEqual(1);
  });
});

describe('demo wallet & monthly period', () => {
  it('returns the UTC calendar month', () => {
    const { start, end } = getMonthlyPeriod(new Date('2026-12-18T12:00:00Z'));
    expect(start.toISOString()).toBe('2026-12-01T00:00:00.000Z');
    expect(end.toISOString()).toBe('2027-01-01T00:00:00.000Z');
  });

  it('creates a fresh wallet and does not roll before period end', () => {
    const wallet = createWallet(new Date('2026-12-18T12:00:00Z'));
    expect(wallet.monthlyUsed).toBe(0);
    expect(wallet.periodStart).toBe('2026-12-01T00:00:00.000Z');
    expect(wallet.periodEnd).toBe('2027-01-01T00:00:00.000Z');

    const before = ensureActivePeriod({ ...wallet, monthlyUsed: 80 }, new Date('2026-12-31T23:59:59Z'));
    expect(before.rolled).toBe(false);
    expect(before.monthlyUsed).toBe(80);
  });

  it('rolls and resets usage after the period ends', () => {
    const wallet = { ...createWallet(new Date('2026-12-18T12:00:00Z')), monthlyUsed: 80 };
    const after = ensureActivePeriod(wallet, new Date('2027-01-01T00:00:00Z'));
    expect(after.rolled).toBe(true);
    expect(after.monthlyUsed).toBe(0);
    expect(after.periodStart).toBe('2027-01-01T00:00:00.000Z');
    expect(after.periodEnd).toBe('2027-02-01T00:00:00.000Z');
  });

  it('normalizes corrupt or missing wallet data safely', () => {
    const now = new Date('2026-12-18T12:00:00Z');
    expect(normalizeWallet(null, now).monthlyUsed).toBe(0);
    expect(normalizeWallet({ monthlyUsed: 'lots' }, now).monthlyUsed).toBe(0);
    const valid = normalizeWallet(
      { periodStart: '2026-12-01T00:00:00.000Z', periodEnd: '2027-01-01T00:00:00.000Z', monthlyUsed: 42 },
      now,
    );
    expect(valid.monthlyUsed).toBe(42);
  });
});

describe('credit snapshot & quota gate', () => {
  it('summarises remaining credits and percent used', () => {
    const snapshot = getCreditSnapshot({ monthlyUsed: 30 });
    expect(snapshot.monthlyGrant).toBe(FREE_MONTHLY_GRANT);
    expect(snapshot.monthlyUsed).toBe(30);
    expect(snapshot.remaining).toBe(70);
    expect(snapshot.percentUsed).toBe(30);
  });

  it('allows a request when the wallet covers the estimate', () => {
    const gate = evaluateCreditGate({ monthlyUsed: 30 }, 5);
    expect(gate.allowed).toBe(true);
    expect(gate.code).toBe('ok');
    expect(gate.upgradeRequired).toBe(false);
    expect(gate.requiredCredits).toBe(5);
  });

  it('blocks with limit_reached when the wallet is empty', () => {
    const gate = evaluateCreditGate({ monthlyUsed: FREE_MONTHLY_GRANT }, 1);
    expect(gate.allowed).toBe(false);
    expect(gate.code).toBe('limit_reached');
    expect(gate.upgradeRequired).toBe(true);
    expect(gate.snapshot.remaining).toBe(0);
    expect(gate.message).toMatch(/used all 100 demo credits/i);
  });

  it('blocks with insufficient_credits and reports the shortfall', () => {
    const gate = evaluateCreditGate({ monthlyUsed: 98 }, 5);
    expect(gate.allowed).toBe(false);
    expect(gate.code).toBe('insufficient_credits');
    expect(gate.shortfall).toBe(3);
    expect(gate.requiredCredits).toBe(5);
    expect(gate.upgradeRequired).toBe(true);
  });
});

describe('credit deduction', () => {
  const now = new Date('2026-12-18T12:00:00Z');

  it('deducts credits and returns the updated snapshot', () => {
    const result = applyCreditDeduction(createWallet(now), 3, now);
    expect(result.deducted).toBe(3);
    expect(result.shortfall).toBe(0);
    expect(result.wallet.monthlyUsed).toBe(3);
    expect(result.snapshot.remaining).toBe(97);
  });

  it('caps the deduction at the available balance and never goes negative', () => {
    const wallet = { ...createWallet(now), monthlyUsed: 98 };
    const result = applyCreditDeduction(wallet, 10, now);
    expect(result.deducted).toBe(2);
    expect(result.shortfall).toBe(8);
    expect(result.wallet.monthlyUsed).toBe(100);
    expect(result.snapshot.remaining).toBe(0);
  });

  it('rolls the wallet over before deducting in a new month', () => {
    const wallet = { ...createWallet(now), monthlyUsed: 100 };
    const result = applyCreditDeduction(wallet, 2, new Date('2027-01-01T00:00:00Z'));
    expect(result.deducted).toBe(2);
    expect(result.wallet.monthlyUsed).toBe(2);
    expect(result.wallet.periodStart).toBe('2027-01-01T00:00:00.000Z');
    expect(result.snapshot.remaining).toBe(98);
  });

  it('is a no-op for zero credits', () => {
    const result = applyCreditDeduction({ ...createWallet(now), monthlyUsed: 10 }, 0, now);
    expect(result.deducted).toBe(0);
    expect(result.wallet.monthlyUsed).toBe(10);
  });
});
