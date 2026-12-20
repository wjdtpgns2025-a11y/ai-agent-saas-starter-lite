import type { AgentMessage, ProviderAdapter, ProviderRequest, ProviderStreamEvent, TokenUsage } from '../types';
import { evaluateMathExpression } from '../tools';

/**
 * Demo Simulation Mode provider (Lite).
 *
 * When no OPENAI_API_KEY is configured (or AI_DEMO_MODE=true) this provider
 * streams a scripted but realistic agent turn:
 *   - it finds a math expression in the prompt and requests a real
 *     `calculator` tool call,
 *   - streams a natural-sounding preamble and final answer,
 *   - reports token usage so the credit meter runs exactly as it does for a
 *     live model.
 *
 * The agent loop executes the tool for real, then calls this provider again
 * with the tool result, so the second call produces the final answer.
 */

export interface SimulatedProviderOptions {
  /** Delay between streamed chunks in ms (set 0 in tests). */
  delayMs?: number;
}

function estimateChars(text: string): number {
  if (!text) return 0;
  return Math.max(1, Math.ceil(text.length / 4));
}

function estimateInputTokens(request: ProviderRequest): number {
  let chars = request.system.length;
  for (const message of request.messages) {
    chars += message.content.length + 8;
    if (message.role === 'assistant' && message.toolCalls) {
      for (const call of message.toolCalls) chars += call.name.length + call.arguments.length;
    }
  }
  return Math.max(16, Math.ceil(chars / 4));
}

function* chunkText(text: string): Generator<string> {
  const parts = text.match(/\S+\s*/g) ?? [text];
  let buffer = '';
  for (const part of parts) {
    buffer += part;
    if (buffer.length >= 10) {
      yield buffer;
      buffer = '';
    }
  }
  if (buffer) yield buffer;
}

function findLastUserText(messages: AgentMessage[]): string {
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    const m = messages[i];
    if (m.role === 'user') return m.content;
  }
  return '';
}

function extractMathExpression(text: string): string | null {
  const candidates = text.match(/[-+(]?\s*\d[\d.,\s()]*?(?:[+\-*/^%]\s*\(?\s*[-+]?\d[\d.,\s()]*)+/g) ?? [];
  for (const candidate of candidates) {
    const expression = candidate.replace(/[,\s]+$/g, '').trim();
    if (!/\d/.test(expression) || !/[+\-*/^%]/.test(expression)) continue;
    try {
      evaluateMathExpression(expression.replace(/,/g, ''));
      return expression.replace(/,/g, '');
    } catch {
      // try the next candidate
    }
  }
  return null;
}

type SimulatedPlan =
  | { kind: 'text'; text: string }
  | { kind: 'tool'; name: string; args: Record<string, unknown>; preamble: string };

const GREETING_PATTERN = /^\s*(hi|hello|hey|yo|help|what can you do\??|who are you\??)\s*[!.?]*\s*$/i;

const GREETING_ANSWER = [
  'Hi! I’m the **AgentBase Lite** demo agent. I’m running in **Demo Simulation Mode** — no API keys needed — so I stream scripted replies, make a real `calculator` tool call and meter every step in credits.',
  '',
  'Try `What is 149 * 23?` to watch the tool call and the credit meter. For real conversations on any topic, add an `OPENAI_API_KEY` and the exact same loop switches to GPT-4o mini or GPT-4o.',
].join('\n');

function planSimulatedStep(userText: string): SimulatedPlan {
  const text = userText.trim();

  if (!text || GREETING_PATTERN.test(text)) {
    return { kind: 'text', text: GREETING_ANSWER };
  }

  const expression = extractMathExpression(text);
  if (expression) {
    return {
      kind: 'tool',
      name: 'calculator',
      args: { expression },
      preamble: 'Let me calculate that with the calculator.',
    };
  }

  return {
    kind: 'text',
    text: [
      'The **Lite** demo is running in **Demo Simulation Mode**, so it only knows the scripted calculator flow without an API key — try `What is 149 * 23?` to see the real tool call and credit deduction.',
      '',
      'Add `OPENAI_API_KEY` to `.env.local` to ask GPT-4o mini or GPT-4o anything through the same streaming loop. The Pro kit adds Anthropic, metering to a database, quotas, auth and Polar billing.',
    ].join('\n'),
  };
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? value.toLocaleString('en-US') : String(Math.round(value * 10000) / 10000);
}

function composeAnswerFromTool(toolName: string, content: string): string {
  let parsed: Record<string, unknown> | null = null;
  try {
    const raw = JSON.parse(content);
    if (typeof raw === 'object' && raw !== null && !Array.isArray(raw)) parsed = raw as Record<string, unknown>;
  } catch {
    parsed = null;
  }

  if (toolName === 'calculator' && parsed && typeof parsed.result === 'number') {
    return [
      `The result is **${formatNumber(parsed.result)}**.`,
      '',
      `I evaluated \`${String(parsed.expression ?? '')}\` with the calculator tool. This step was metered just like a live model call.`,
    ].join('\n');
  }

  const fallback = content.length > 600 ? `${content.slice(0, 600)}…` : content;
  return `Here’s what the tool returned:\n\n${fallback}`;
}

export function createSimulatedProvider(options: SimulatedProviderOptions = {}): ProviderAdapter {
  const delayMs = options.delayMs ?? 16;

  return {
    id: 'simulated',
    async *stream(request): AsyncGenerator<ProviderStreamEvent, void, void> {
      const sleep = async () => {
        if (delayMs > 0) await new Promise((resolve) => setTimeout(resolve, delayMs));
      };
      const checkAbort = () => {
        if (request.signal?.aborted) {
          const error = new Error('Aborted');
          error.name = 'AbortError';
          throw error;
        }
      };

      const inputTokens = estimateInputTokens(request);
      const lastMessage = request.messages[request.messages.length - 1];

      const streamAnswer = async function* (answer: string): AsyncGenerator<ProviderStreamEvent, void, void> {
        for (const chunk of chunkText(answer)) {
          checkAbort();
          await sleep();
          yield { type: 'text_delta', text: chunk };
        }
        const usage: TokenUsage = { inputTokens, outputTokens: estimateChars(answer) };
        yield { type: 'usage', usage };
        yield { type: 'done', stopReason: 'end_turn' };
      };

      // Second step of the loop: a tool has just run → compose the final answer.
      if (lastMessage?.role === 'tool') {
        const answer = composeAnswerFromTool(lastMessage.name, lastMessage.content);
        yield* streamAnswer(answer);
        return;
      }

      const userText = findLastUserText(request.messages);
      const plan = planSimulatedStep(userText);

      if (plan.kind === 'text') {
        yield* streamAnswer(plan.text);
        return;
      }

      // A tool call plan: stream the preamble first, then request the tool.
      for (const chunk of chunkText(plan.preamble)) {
        checkAbort();
        await sleep();
        yield { type: 'text_delta', text: chunk };
      }

      yield {
        type: 'tool_call',
        id: `call_sim_${Date.now().toString(36)}`,
        name: plan.name,
        arguments: JSON.stringify(plan.args),
      };
      yield {
        type: 'usage',
        usage: { inputTokens, outputTokens: estimateChars(plan.preamble) },
      };
      yield { type: 'done', stopReason: 'tool_use' };
    },
  };
}
