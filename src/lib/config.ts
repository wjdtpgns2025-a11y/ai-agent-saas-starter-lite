/**
 * Runtime flags and product constants for the Lite edition.
 * Everything defaults to a zero-config demo so the app runs with an empty
 * `.env.local`; add an OpenAI key to switch the agent to live models.
 */

/** Polar checkout link for the Pro edition of this kit ($149, one-time). */
export const PRO_UPGRADE_URL =
  'https://buy.polar.sh/polar_cl_vl4gcTXKC1vkJriLz354IZm8V5RwCBeFKnAQo44kYga';

export const PRO_PRICE_LABEL = '$149';
export const PRO_PRODUCT_NAME = 'AI Agent SaaS Starter Kit — Pro';

export function getAppName(): string {
  return process.env.NEXT_PUBLIC_APP_NAME?.trim() || 'AgentBase Lite';
}

export function getAppUrl(): string {
  const raw = process.env.NEXT_PUBLIC_APP_URL?.trim() || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function hasOpenAiKey(): boolean {
  return Boolean(process.env.OPENAI_API_KEY?.trim());
}

/**
 * Demo Simulation Mode: active when explicitly forced with AI_DEMO_MODE=true,
 * or when no OpenAI API key is configured at all.
 */
export function isAiDemoMode(): boolean {
  if (process.env.AI_DEMO_MODE === 'true') return true;
  if (process.env.AI_DEMO_MODE === 'false') return false;
  return !hasOpenAiKey();
}
