import { describe, expect, it } from 'vitest';
import { evaluateMathExpression, parseToolArguments } from '@/lib/agent/tools';

describe('calculator tool (safe math evaluator)', () => {
  it('evaluates arithmetic with correct precedence', () => {
    expect(evaluateMathExpression('2 + 2 * 2')).toBe(6);
    expect(evaluateMathExpression('(2 + 2) * 2')).toBe(8);
    expect(evaluateMathExpression('149 * 23')).toBe(3427);
    expect(evaluateMathExpression('10 / 4')).toBe(2.5);
    expect(evaluateMathExpression('10 % 3')).toBe(1);
    expect(evaluateMathExpression('2 ^ 3 ^ 2')).toBe(512); // right-associative
    expect(evaluateMathExpression('-3 + 5')).toBe(2);
    expect(evaluateMathExpression('1.5 * 2')).toBe(3);
    expect(evaluateMathExpression('((1 + 2) * (3 + 4)) / 7')).toBe(3);
  });

  it('rejects unsafe or invalid input', () => {
    expect(() => evaluateMathExpression('process.exit(1)')).toThrow();
    expect(() => evaluateMathExpression('2 +')).toThrow();
    expect(() => evaluateMathExpression('(2 + 3')).toThrow();
    expect(() => evaluateMathExpression('1 / 0')).toThrow(/Division by zero/);
    expect(() => evaluateMathExpression('')).toThrow();
    expect(() => evaluateMathExpression('9'.repeat(201))).toThrow(/too long/);
    expect(() => evaluateMathExpression('1..2 + 3')).toThrow();
  });
});

describe('tool argument parsing', () => {
  it('parses JSON objects and reports invalid arguments', () => {
    expect(parseToolArguments('{"expression":"1+1"}')).toEqual({ ok: true, value: { expression: '1+1' } });
    expect(parseToolArguments('')).toEqual({ ok: true, value: {} });
    expect(parseToolArguments('not json').ok).toBe(false);
    expect(parseToolArguments('[1,2]').ok).toBe(false);
  });
});
