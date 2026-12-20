import type { ProviderToolSpec, ToolRunResult } from './types';

/**
 * Built-in tools for the Lite edition.
 *
 * Lite ships the safe `calculator` tool (a recursive-descent math evaluator —
 * no eval, no Function). The Pro edition adds `get_current_time`,
 * `search_knowledge_base` and a database-backed `save_note` tool.
 */

export type ToolContext = Record<string, never>;

export interface AgentTool {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  execute(args: Record<string, unknown>, ctx: ToolContext): Promise<string>;
}

const MAX_TOOL_OUTPUT_CHARS = 6000;

// ── Safe math evaluator (recursive descent, no eval / Function) ────────────

type MathToken = { type: 'number'; value: number } | { type: 'op'; value: string };

function tokenizeMath(expression: string): MathToken[] {
  const tokens: MathToken[] = [];
  let i = 0;
  while (i < expression.length) {
    const ch = expression[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (/[0-9.]/.test(ch)) {
      let j = i;
      while (j < expression.length && /[0-9.]/.test(expression[j])) j += 1;
      const raw = expression.slice(i, j);
      if ((raw.match(/\./g) ?? []).length > 1) throw new Error(`Invalid number: ${raw}`);
      const value = Number(raw);
      if (!Number.isFinite(value)) throw new Error(`Invalid number: ${raw}`);
      tokens.push({ type: 'number', value });
      i = j;
      continue;
    }
    if ('+-*/%^()'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i += 1;
      continue;
    }
    throw new Error(`Unsupported character "${ch}" — only numbers and + - * / % ^ ( ) are allowed.`);
  }
  return tokens;
}

/** Evaluate a basic arithmetic expression safely. Supports + - * / % ^ and parentheses. */
export function evaluateMathExpression(expression: string): number {
  if (typeof expression !== 'string' || expression.trim().length === 0) {
    throw new Error('Expression is empty.');
  }
  if (expression.length > 200) throw new Error('Expression is too long.');
  const tokens = tokenizeMath(expression);
  let pos = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  function parseExpression(): number {
    let value = parseTerm();
    while (peek()?.type === 'op' && (peek()!.value === '+' || peek()!.value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  function parseTerm(): number {
    let value = parsePower();
    while (peek()?.type === 'op' && (peek()!.value === '*' || peek()!.value === '/' || peek()!.value === '%')) {
      const op = consume().value;
      const right = parsePower();
      if ((op === '/' || op === '%') && right === 0) throw new Error('Division by zero.');
      value = op === '*' ? value * right : op === '/' ? value / right : value % right;
    }
    return value;
  }

  function parsePower(): number {
    const base = parseUnary();
    if (peek()?.type === 'op' && peek()!.value === '^') {
      consume();
      const exponent = parsePower();
      return base ** exponent;
    }
    return base;
  }

  function parseUnary(): number {
    const token = peek();
    if (token?.type === 'op' && (token.value === '-' || token.value === '+')) {
      consume();
      const value = parseUnary();
      return token.value === '-' ? -value : value;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const token = consume();
    if (!token) throw new Error('Unexpected end of expression.');
    if (token.type === 'number') return token.value;
    if (token.value === '(') {
      const value = parseExpression();
      const close = consume();
      if (!close || close.type !== 'op' || close.value !== ')') throw new Error('Missing closing parenthesis.');
      return value;
    }
    throw new Error(`Unexpected token "${token.value}".`);
  }

  const result = parseExpression();
  if (pos < tokens.length) throw new Error(`Unexpected token "${tokens[pos].value}".`);
  if (!Number.isFinite(result)) throw new Error('Result is not a finite number.');
  return result;
}

// ── Built-in tool ───────────────────────────────────────────────────────────

export const calculatorTool: AgentTool = {
  name: 'calculator',
  description:
    'Evaluates an arithmetic expression (+ - * / % ^ and parentheses). Use it for any math instead of calculating mentally.',
  parameters: {
    type: 'object',
    properties: {
      expression: { type: 'string', description: 'Arithmetic expression, e.g. "149 * 23" or "(1200 + 800) / 4".' },
    },
    required: ['expression'],
    additionalProperties: false,
  },
  async execute(args) {
    const expression = typeof args.expression === 'string' ? args.expression : '';
    const result = evaluateMathExpression(expression);
    const rounded = Math.round(result * 1e10) / 1e10;
    return JSON.stringify({ expression, result: rounded });
  },
};

export const TOOLS: AgentTool[] = [calculatorTool];

export function getToolByName(name: string): AgentTool | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

export function toProviderToolSpecs(tools: AgentTool[] = TOOLS): ProviderToolSpec[] {
  return tools.map((tool) => ({ name: tool.name, description: tool.description, parameters: tool.parameters }));
}

export type ParsedToolArguments =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; error: string };

export function parseToolArguments(raw: string): ParsedToolArguments {
  const text = (raw ?? '').trim();
  if (!text) return { ok: true, value: {} };
  try {
    const parsed = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ok: false, error: 'arguments must be a JSON object' };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'invalid JSON' };
  }
}

/** Execute a tool and convert any exception into an error string the model can read. */
export async function executeToolSafely(
  tool: AgentTool,
  args: Record<string, unknown>,
  ctx: ToolContext,
): Promise<ToolRunResult> {
  const startedAt = Date.now();
  try {
    const content = await tool.execute(args, ctx);
    const fitted = content.length > MAX_TOOL_OUTPUT_CHARS ? `${content.slice(0, MAX_TOOL_OUTPUT_CHARS)}…` : content;
    return { content: fitted, isError: false, durationMs: Date.now() - startedAt };
  } catch (error) {
    return {
      content: `Error: ${error instanceof Error ? error.message : String(error)}`,
      isError: true,
      durationMs: Date.now() - startedAt,
    };
  }
}
