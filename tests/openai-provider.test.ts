import { describe, expect, it, vi } from 'vitest';
import { createOpenAiProvider, toOpenAiMessages } from '@/lib/agent/providers/openai';
import { getModel } from '@/lib/agent/models';

const mini = getModel('gpt-4o-mini');

function streamFrom(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) controller.enqueue(encoder.encode(chunk));
      controller.close();
    },
  });
}

describe('OpenAI adapter', () => {
  it('maps system, user, assistant and tool messages to OpenAI chat format', () => {
    const messages = toOpenAiMessages('system prompt', [
      { role: 'user', content: 'What is 2+2?' },
      {
        role: 'assistant',
        content: '',
        toolCalls: [{ id: 'call_1', name: 'calculator', arguments: '{"expression":"2+2"}' }],
      },
      { role: 'tool', toolCallId: 'call_1', name: 'calculator', content: '{"result":4}' },
    ]);

    expect(messages[0]).toEqual({ role: 'system', content: 'system prompt' });
    expect(messages[1]).toEqual({ role: 'user', content: 'What is 2+2?' });
    expect(messages[2]).toMatchObject({
      role: 'assistant',
      content: null,
      tool_calls: [{ id: 'call_1', type: 'function', function: { name: 'calculator', arguments: '{"expression":"2+2"}' } }],
    });
    expect(messages[3]).toEqual({ role: 'tool', tool_call_id: 'call_1', content: '{"result":4}' });
  });

  it('streams text deltas and reports token usage', async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        streamFrom([
          'data: {"choices":[{"delta":{"content":"Hello"}}]}\n\n',
          'data: {"choices":[{"delta":{"content":" world"},"finish_reason":"stop"}],"usage":{"prompt_tokens":12,"completion_tokens":3}}\n\n',
          'data: [DONE]\n\n',
        ]),
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const provider = createOpenAiProvider('sk-test');
    const events = [];
    for await (const event of provider.stream({
      model: mini,
      system: 'You are a test agent.',
      messages: [{ role: 'user', content: 'Say hi' }],
      tools: [],
      maxOutputTokens: 128,
    })) {
      events.push(event);
    }

    expect(events).toEqual([
      { type: 'text_delta', text: 'Hello' },
      { type: 'text_delta', text: ' world' },
      { type: 'usage', usage: { inputTokens: 12, outputTokens: 3 } },
      { type: 'done', stopReason: 'end_turn' },
    ]);
    expect(fetchMock).toHaveBeenCalledOnce();
    vi.unstubAllGlobals();
  });

  it('accumulates streamed tool call deltas', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          streamFrom([
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"calculator","arguments":"{\\"expression\\":"}}]}}]}\n\n',
            'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"arguments":"\\"149*23\\"}"}}]},"finish_reason":"tool_calls"}],"usage":{"prompt_tokens":20,"completion_tokens":10}}\n\n',
            'data: [DONE]\n\n',
          ]),
          { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
        ),
      ),
    );

    const provider = createOpenAiProvider('sk-test');
    const events = [];
    for await (const event of provider.stream({
      model: mini,
      system: 'You are a test agent.',
      messages: [{ role: 'user', content: 'What is 149 * 23?' }],
      tools: [{ name: 'calculator', description: 'math', parameters: { type: 'object' } }],
      maxOutputTokens: 128,
    })) {
      events.push(event);
    }

    expect(events.find((e) => e.type === 'tool_call')).toEqual({
      type: 'tool_call',
      id: 'call_1',
      name: 'calculator',
      arguments: '{"expression":"149*23"}',
    });
    expect(events[events.length - 1]).toEqual({ type: 'done', stopReason: 'tool_use' });
    vi.unstubAllGlobals();
  });
});
