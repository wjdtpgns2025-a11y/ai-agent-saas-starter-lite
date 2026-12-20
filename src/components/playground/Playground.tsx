'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import {
  AlertTriangleIcon,
  ArrowRightIcon,
  CheckIcon,
  CopyIcon,
  SparklesIcon,
  StopIcon,
  WrenchIcon,
  SendIcon,
} from '@/components/icons';
import { MarkdownLite } from '@/components/ui/MarkdownLite';
import type { AgentStreamEvent } from '@/lib/agent/stream-events';
import type { PlaygroundConfig } from '@/lib/agent/service';
import {
  applyCreditDeduction,
  createWallet,
  ensureActivePeriod,
  evaluateCreditGate,
  FREE_MONTHLY_GRANT,
  getCreditSnapshot,
  normalizeWallet,
  type WalletState,
} from '@/lib/credits';
import { PRO_PRICE_LABEL, PRO_UPGRADE_URL } from '@/lib/config';
import { cn, formatNumber, formatUsd } from '@/lib/utils';

const WALLET_STORAGE_KEY = 'agentbase-lite-wallet-v1';

interface PlaygroundProps {
  config: PlaygroundConfig;
}

type ToolSegment = {
  type: 'tool';
  id: string;
  name: string;
  arguments: string;
  status: 'running' | 'done' | 'error';
  content?: string;
  durationMs?: number;
  step: number;
};

type Segment =
  | { type: 'text'; text: string }
  | ToolSegment
  | { type: 'error'; message: string; tone?: 'error' | 'muted' };

interface UsageSummary {
  steps: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  creditsDeducted: number;
  stopReason?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  segments?: Segment[];
  pending?: boolean;
  usage?: UsageSummary;
}

const STARTER_PROMPTS = [
  'What is 149 * 23?',
  '(1200 + 800) / 4',
  '2 ^ 10',
  'What can you do?',
];

let idCounter = 0;
function nextId(prefix: string): string {
  idCounter += 1;
  return `${prefix}_${Date.now().toString(36)}_${idCounter}`;
}

function assistantText(message: ChatMessage): string {
  return (message.segments ?? [])
    .filter((segment): segment is Extract<Segment, { type: 'text' }> => segment.type === 'text')
    .map((segment) => segment.text)
    .join('')
    .trim();
}

function summarizeToolArgs(argsJson: string): string {
  try {
    const args = JSON.parse(argsJson) as Record<string, unknown>;
    const value = args.expression ?? args.query ?? args.timezone ?? args.title ?? args.content;
    if (typeof value === 'string') return value;
    return JSON.stringify(args);
  } catch {
    return argsJson;
  }
}

function summarizeToolResult(name: string, content: string): string {
  try {
    const parsed = JSON.parse(content) as Record<string, unknown>;
    if (name === 'calculator' && typeof parsed.result === 'number') {
      return `${String(parsed.expression ?? '')} = ${parsed.result.toLocaleString('en-US')}`;
    }
  } catch {
    // fall through
  }
  return content.length > 140 ? `${content.slice(0, 140)}…` : content;
}

export function Playground({ config }: PlaygroundProps) {
  const modelOptions = useMemo(() => {
    if (config.aiDemoMode) {
      return [{ value: config.simulatedModelId, label: 'Agent Simulator (Demo)', note: 'Demo Simulation Mode' }];
    }
    const options: Array<{ value: string; label: string; note?: string }> = [];
    for (const model of config.models) {
      options.push({
        value: model.id,
        label: `${model.label}${model.available ? '' : ' · simulated'}`,
        note: model.available ? undefined : 'no API key — runs the simulator',
      });
    }
    options.push({ value: config.simulatedModelId, label: 'Agent Simulator (Demo)', note: 'no API key needed' });
    return options;
  }, [config]);

  const defaultModel = useMemo(() => {
    const live = modelOptions.find(
      (option) => option.value !== config.simulatedModelId && !option.note?.startsWith('no API key'),
    );
    return live?.value ?? config.simulatedModelId;
  }, [modelOptions, config.simulatedModelId]);

  const [selectedModel, setSelectedModel] = useState(defaultModel);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [wallet, setWallet] = useState<WalletState | null>(null);
  const [blocked, setBlocked] = useState<{ message: string; code?: string } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [liveDemoMode, setLiveDemoMode] = useState<boolean | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  const isDemo = liveDemoMode ?? config.aiDemoMode;
  const snapshot = wallet ? getCreditSnapshot(wallet) : null;
  const outOfCredits = snapshot ? snapshot.remaining <= 0 : false;

  // Load (or create) the browser-side demo wallet once on mount.
  useEffect(() => {
    let initial: WalletState;
    try {
      const raw = window.localStorage.getItem(WALLET_STORAGE_KEY);
      initial = raw ? normalizeWallet(JSON.parse(raw) as unknown) : createWallet();
    } catch {
      initial = createWallet();
    }
    setWallet(initial);
    try {
      window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(initial));
    } catch {
      // localStorage may be unavailable (private mode) — the meter still works for this session.
    }
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  }, [messages]);

  const updateWallet = useCallback((updater: (current: WalletState) => WalletState) => {
    setWallet((current) => {
      if (!current) return current;
      const next = updater(ensureActivePeriod(current, new Date()));
      try {
        window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage failures
      }
      return next;
    });
  }, []);

  const resetWallet = useCallback(() => {
    const fresh = createWallet();
    setWallet(fresh);
    setBlocked(null);
    try {
      window.localStorage.setItem(WALLET_STORAGE_KEY, JSON.stringify(fresh));
    } catch {
      // ignore
    }
  }, []);

  const patchAssistant = useCallback((id: string, updater: (message: ChatMessage) => ChatMessage) => {
    setMessages((prev) => prev.map((message) => (message.id === id ? updater(message) : message)));
  }, []);

  const applyEvent = useCallback(
    (event: AgentStreamEvent, assistantId: string) => {
      switch (event.type) {
        case 'meta':
          setLiveDemoMode(event.demoMode);
          break;
        case 'text_delta':
          patchAssistant(assistantId, (message) => {
            const segments = [...(message.segments ?? [])];
            const last = segments[segments.length - 1];
            if (last && last.type === 'text') {
              segments[segments.length - 1] = { ...last, text: last.text + event.text };
            } else {
              segments.push({ type: 'text', text: event.text });
            }
            return { ...message, segments };
          });
          break;
        case 'tool_call':
          patchAssistant(assistantId, (message) => ({
            ...message,
            segments: [
              ...(message.segments ?? []),
              {
                type: 'tool',
                id: event.id,
                name: event.name,
                arguments: event.arguments,
                status: 'running',
                step: event.step,
              },
            ],
          }));
          break;
        case 'tool_result':
          patchAssistant(assistantId, (message) => ({
            ...message,
            segments: (message.segments ?? []).map((segment) =>
              segment.type === 'tool' && segment.id === event.id
                ? {
                    ...segment,
                    status: event.isError ? 'error' : 'done',
                    content: event.content,
                    durationMs: event.durationMs,
                  }
                : segment,
            ),
          }));
          break;
        case 'usage':
          updateWallet((current) => applyCreditDeduction(current, event.creditsDeducted).wallet);
          patchAssistant(assistantId, (message) => {
            const previous = message.usage;
            return {
              ...message,
              usage: {
                steps: event.step,
                inputTokens: (previous?.inputTokens ?? 0) + event.inputTokens,
                outputTokens: (previous?.outputTokens ?? 0) + event.outputTokens,
                costUsd: (previous?.costUsd ?? 0) + event.costUsd,
                creditsDeducted: (previous?.creditsDeducted ?? 0) + event.creditsDeducted,
              },
            };
          });
          break;
        case 'done':
          patchAssistant(assistantId, (message) => ({
            ...message,
            pending: false,
            usage: {
              steps: event.steps || message.usage?.steps || 0,
              inputTokens: event.inputTokens,
              outputTokens: event.outputTokens,
              costUsd: event.costUsd,
              creditsDeducted: event.creditsDeducted,
              stopReason: event.stopReason,
            },
          }));
          break;
        case 'error':
          patchAssistant(assistantId, (message) => ({
            ...message,
            segments: [...(message.segments ?? []), { type: 'error', message: event.message }],
          }));
          break;
        default:
          break;
      }
    },
    [patchAssistant, updateWallet],
  );

  const send = useCallback(
    async (rawText?: string) => {
      const text = (rawText ?? input).trim();
      if (!text || busy || !wallet) return;

      const activeWallet = ensureActivePeriod(wallet, new Date());
      const gate = evaluateCreditGate(activeWallet, 1);
      if (!gate.allowed) {
        setBlocked({ message: gate.message, code: gate.code });
        return;
      }

      setBlocked(null);
      const userMessage: ChatMessage = { id: nextId('u'), role: 'user', content: text };
      const assistantId = nextId('a');
      const assistantMessage: ChatMessage = { id: assistantId, role: 'assistant', content: '', segments: [], pending: true };

      const apiMessages = [...messages, userMessage]
        .map((message) => ({
          role: message.role,
          content: message.role === 'user' ? message.content : assistantText(message),
        }))
        .filter((message) => message.content.length > 0)
        .slice(-16);

      setMessages((prev) => [...prev, userMessage, assistantMessage]);
      setInput('');
      if (textareaRef.current) textareaRef.current.style.height = 'auto';
      setBusy(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        const response = await fetch('/api/chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ model: selectedModel, messages: apiMessages }),
          signal: controller.signal,
        });

        if (!response.ok || !response.body) {
          const data = (await response.json().catch(() => ({}))) as { message?: string; code?: string };
          const message = data.message ?? 'The agent request failed. Please try again.';
          patchAssistant(assistantId, (current) => ({
            ...current,
            pending: false,
            segments: [{ type: 'error', message }],
          }));
          return;
        }

        const reader = response.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          let boundary = buffer.indexOf('\n\n');
          while (boundary !== -1) {
            const chunk = buffer.slice(0, boundary).trim();
            buffer = buffer.slice(boundary + 2);
            if (chunk.startsWith('data:')) {
              try {
                const event = JSON.parse(chunk.slice(5).trim()) as AgentStreamEvent;
                applyEvent(event, assistantId);
              } catch {
                // ignore malformed events
              }
            }
            boundary = buffer.indexOf('\n\n');
          }
        }
      } catch (error) {
        if ((error as Error).name === 'AbortError') {
          patchAssistant(assistantId, (current) => ({
            ...current,
            pending: false,
            segments: [...(current.segments ?? []), { type: 'error', message: 'Stopped — completed steps were still counted.', tone: 'muted' }],
          }));
        } else {
          patchAssistant(assistantId, (current) => ({
            ...current,
            pending: false,
            segments: [...(current.segments ?? []), { type: 'error', message: 'Network error — check your connection and try again.' }],
          }));
        }
      } finally {
        setBusy(false);
        abortRef.current = null;
      }
    },
    [applyEvent, busy, input, messages, patchAssistant, selectedModel, wallet],
  );

  function stop() {
    abortRef.current?.abort();
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void send();
    }
  }

  async function copyMessage(message: ChatMessage) {
    const text = assistantText(message);
    if (!text) return;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(message.id);
      setTimeout(() => setCopiedId((current) => (current === message.id ? null : current)), 1500);
    } catch {
      // clipboard unavailable
    }
  }

  const creditPercent = snapshot ? Math.max(2, 100 - snapshot.percentUsed) : 100;
  const displayedModel = modelOptions.find((option) => option.value === selectedModel);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Playground</h1>
          <p className="mt-1 text-sm text-slate-400">
            Chat with the Lite agent — every streamed step, tool call and credit is visible in real time.
          </p>
        </div>

        <div className="w-full max-w-xs rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Demo credits remaining</span>
            <span className={cn('font-mono font-medium', outOfCredits ? 'text-rose-300' : 'text-white')}>
              {snapshot ? formatNumber(snapshot.remaining) : '—'}
              <span className="text-slate-500"> / {formatNumber(FREE_MONTHLY_GRANT)}</span>
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className={cn(
                'h-full rounded-full transition-all duration-500',
                outOfCredits ? 'bg-rose-400' : snapshot && snapshot.percentUsed >= 80 ? 'bg-amber-400' : 'bg-gradient-to-r from-brand-400 to-violet-400',
              )}
              style={{ width: `${creditPercent}%` }}
            />
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-500">
            <span>
              Free demo wallet · {snapshot ? snapshot.monthlyUsed : 0} / {formatNumber(FREE_MONTHLY_GRANT)} used
            </span>
            <button
              type="button"
              onClick={resetWallet}
              className="font-medium text-slate-400 underline-offset-2 transition hover:text-slate-200 hover:underline"
            >
              Reset
            </button>
          </div>
        </div>
      </div>

      {/* Blocked / upgrade banner */}
      {blocked || outOfCredits ? (
        <div className="flex flex-col gap-4 rounded-2xl border border-rose-400/30 bg-rose-500/10 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
          <div className="flex items-start gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-rose-500/15 text-rose-300">
              <AlertTriangleIcon className="h-5 w-5" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-rose-100">
                {outOfCredits ? 'You’ve run out of demo credits' : 'Request blocked by the credit gate'}
              </h3>
              <p className="mt-0.5 text-sm text-rose-200/80">
                {blocked?.message ??
                  'Your demo wallet is empty and new agent runs are paused. Reset the demo wallet, or upgrade to Pro for database-backed metering, quotas, auth and Polar billing.'}
              </p>
            </div>
          </div>
          <a
            href={PRO_UPGRADE_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="inline-flex h-10 shrink-0 items-center justify-center gap-1.5 rounded-xl bg-white px-4 text-sm font-semibold text-ink-950 transition hover:bg-slate-100"
          >
            Upgrade to Pro ({PRO_PRICE_LABEL})
            <ArrowRightIcon className="h-4 w-4" />
          </a>
        </div>
      ) : null}

      {/* Chat panel */}
      <div className="flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] shadow-2xl shadow-black/30">
        {/* Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2.5">
            <SparklesIcon className="h-4 w-4 text-brand-300" />
            <span className="text-sm font-medium text-white">Agent chat</span>
            {isDemo ? (
              <span className="rounded-full border border-amber-400/25 bg-amber-400/10 px-2 py-0.5 text-[11px] font-medium text-amber-200">
                Demo Simulation Mode
              </span>
            ) : (
              <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[11px] font-medium text-emerald-200">
                Live models
              </span>
            )}
          </div>

          <div className="flex items-center gap-3">
            <span className="hidden text-[11px] text-slate-500 sm:inline">Up to {config.maxSteps} steps / run</span>
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <span className="sr-only">Model</span>
              <select
                value={selectedModel}
                onChange={(event) => setSelectedModel(event.target.value)}
                disabled={busy}
                className="h-9 rounded-lg border border-white/10 bg-ink-950/80 px-2.5 text-xs text-slate-200 focus:border-brand-400/60 focus:outline-none focus:ring-2 focus:ring-brand-500/25"
              >
                {modelOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                    {option.note ? ` — ${option.note}` : ''}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </div>

        {/* Messages */}
        <div ref={scrollRef} className="scroll-slim h-[540px] overflow-y-auto px-4 py-5 sm:px-6">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-brand-500/[0.12] text-brand-300 ring-1 ring-inset ring-brand-400/25">
                <SparklesIcon className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-lg font-semibold text-white">Ask your agent anything</h2>
              <p className="mt-1.5 max-w-md text-sm text-slate-400">
                {isDemo
                  ? 'The simulator streams a scripted reply, performs a real calculator tool call and deducts credits from your demo wallet — no API key needed.'
                  : `Connected to ${displayedModel?.label ?? 'your model'} with tools, streaming and per-step credit metering.`}
              </p>
              <div className="mt-5 grid w-full max-w-lg gap-2 sm:grid-cols-2">
                {STARTER_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void send(prompt)}
                    disabled={busy || outOfCredits || !wallet}
                    className="rounded-xl border border-white/10 bg-white/[0.03] px-3.5 py-2.5 text-left text-[13px] text-slate-300 transition hover:border-brand-400/40 hover:bg-brand-500/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-5">
              {messages.map((message) =>
                message.role === 'user' ? (
                  <div key={message.id} className="flex justify-end">
                    <div className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-500 px-4 py-2.5 text-[14px] leading-relaxed text-white shadow-lg shadow-brand-500/15 sm:max-w-[75%]">
                      {message.content}
                    </div>
                  </div>
                ) : (
                  <div key={message.id} className="flex gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-violet-500 text-white shadow-md shadow-brand-500/20">
                      <SparklesIcon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1 space-y-2.5">
                      {(message.segments ?? []).map((segment, index) => {
                        if (segment.type === 'text') {
                          return (
                            <div key={index} className="rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.04] px-4 py-3">
                              <MarkdownLite
                                text={segment.text}
                                className={message.pending && index === (message.segments?.length ?? 0) - 1 ? 'stream-caret' : ''}
                              />
                            </div>
                          );
                        }
                        if (segment.type === 'tool') {
                          return <ToolCard key={segment.id} segment={segment} />;
                        }
                        return (
                          <div
                            key={index}
                            className={cn(
                              'flex items-start gap-2 rounded-xl border px-3.5 py-2.5 text-[13px]',
                              segment.tone === 'muted'
                                ? 'border-white/10 bg-white/[0.03] text-slate-400'
                                : 'border-rose-400/25 bg-rose-500/10 text-rose-200',
                            )}
                          >
                            {segment.tone === 'muted' ? null : <AlertTriangleIcon className="mt-0.5 h-4 w-4 shrink-0" />}
                            <span>{segment.message}</span>
                          </div>
                        );
                      })}

                      {message.pending && (message.segments?.length ?? 0) === 0 ? (
                        <div className="flex items-center gap-2 rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.04] px-4 py-3 text-sm text-slate-400">
                          <span className="flex gap-1">
                            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand-300" />
                            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand-300 [animation-delay:150ms]" />
                            <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand-300 [animation-delay:300ms]" />
                          </span>
                          Thinking…
                        </div>
                      ) : null}

                      {message.usage && !message.pending ? (
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 pl-1 font-mono text-[11px] text-slate-500">
                          <span>
                            {message.usage.steps} step{message.usage.steps === 1 ? '' : 's'}
                          </span>
                          <span className="text-slate-700">·</span>
                          <span>
                            {formatNumber(message.usage.inputTokens)} in / {formatNumber(message.usage.outputTokens)} out tok
                          </span>
                          <span className="text-slate-700">·</span>
                          <span>{formatUsd(message.usage.costUsd)}</span>
                          {message.usage.creditsDeducted > 0 ? (
                            <span className="rounded-full bg-amber-400/10 px-2 py-0.5 font-sans font-medium text-amber-300">
                              −{message.usage.creditsDeducted} credit{message.usage.creditsDeducted === 1 ? '' : 's'}
                            </span>
                          ) : null}
                          {message.usage.stopReason === 'max_steps' ? (
                            <span className="rounded-full bg-white/5 px-2 py-0.5 font-sans text-slate-400">stopped at step limit</span>
                          ) : null}
                          {assistantText(message) ? (
                            <button
                              type="button"
                              onClick={() => void copyMessage(message)}
                              className="ml-auto inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-sans text-slate-500 transition hover:bg-white/5 hover:text-slate-300"
                            >
                              {copiedId === message.id ? (
                                <>
                                  <CheckIcon className="h-3 w-3 text-emerald-400" /> Copied
                                </>
                              ) : (
                                <>
                                  <CopyIcon className="h-3 w-3" /> Copy
                                </>
                              )}
                            </button>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  </div>
                ),
              )}
            </div>
          )}
        </div>

        {/* Composer */}
        <div className="border-t border-white/[0.08] bg-ink-950/50 px-4 py-4 sm:px-6">
          <div className="flex items-end gap-2.5">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={(event) => {
                setInput(event.target.value);
                const el = event.currentTarget;
                el.style.height = 'auto';
                el.style.height = `${Math.min(160, el.scrollHeight)}px`;
              }}
              onKeyDown={onKeyDown}
              rows={1}
              placeholder={outOfCredits ? 'Out of demo credits — reset the wallet or upgrade to Pro' : 'Message your agent…  (Enter to send, Shift+Enter for a new line)'}
              className="scroll-slim max-h-40 min-h-[46px] flex-1 resize-none rounded-xl border border-white/10 bg-ink-950/80 px-3.5 py-3 text-[14px] text-white placeholder:text-slate-600 focus:border-brand-400/60 focus:outline-none focus:ring-2 focus:ring-brand-500/25 disabled:opacity-60"
            />
            {busy ? (
              <button
                type="button"
                onClick={stop}
                className="inline-flex h-[46px] shrink-0 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-4 text-sm font-medium text-white transition hover:bg-white/10"
              >
                <StopIcon className="h-3.5 w-3.5" />
                Stop
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void send()}
                disabled={input.trim().length === 0 || outOfCredits || !wallet}
                className="inline-flex h-[46px] shrink-0 items-center gap-2 rounded-xl bg-brand-500 px-4 text-sm font-semibold text-white shadow-lg shadow-brand-500/20 transition hover:bg-brand-400 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none"
              >
                <SendIcon className="h-4 w-4" />
                Send
              </button>
            )}
          </div>
          <p className="mt-2.5 text-[11px] leading-relaxed text-slate-500">
            Every inference step is metered: input/output tokens, estimated cost and credits deducted are computed per step and
            counted against the browser demo wallet.{' '}
            {isDemo
              ? 'Demo Simulation Mode is on — the simulator makes a real calculator tool call; add OPENAI_API_KEY to switch to live models.'
              : ''}
          </p>
          <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
            Lite keeps the wallet in your browser. Pro writes usage events to a database, enforces plan quotas and bills with{' '}
            <a
              href={PRO_UPGRADE_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="font-medium text-brand-300 underline-offset-2 hover:underline"
            >
              Polar → Upgrade to Pro ({PRO_PRICE_LABEL})
            </a>
            .
          </p>
        </div>
      </div>
    </div>
  );
}

function ToolCard({ segment }: { segment: ToolSegment }) {
  const argSummary = summarizeToolArgs(segment.arguments);
  const resultSummary = segment.content ? summarizeToolResult(segment.name, segment.content) : '';

  return (
    <div
      className={cn(
        'rounded-xl border px-3.5 py-2.5',
        segment.status === 'running'
          ? 'border-brand-400/30 bg-brand-500/[0.07]'
          : segment.status === 'error'
            ? 'border-rose-400/25 bg-rose-500/[0.07]'
            : 'border-white/10 bg-white/[0.03]',
      )}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2 text-xs">
          <WrenchIcon className={cn('h-3.5 w-3.5 shrink-0', segment.status === 'running' ? 'animate-pulse text-brand-300' : 'text-brand-300')} />
          <span className="font-mono font-medium text-brand-200">{segment.name}</span>
          <span className="truncate font-mono text-[11px] text-slate-500">{argSummary}</span>
        </div>
        <div className="flex shrink-0 items-center gap-1.5 text-[11px]">
          {segment.status === 'running' ? (
            <span className="flex items-center gap-1.5 text-brand-200">
              <span className="h-1.5 w-1.5 animate-pulse-dot rounded-full bg-brand-300" />
              Running…
            </span>
          ) : segment.status === 'error' ? (
            <span className="flex items-center gap-1 text-rose-300">
              <AlertTriangleIcon className="h-3 w-3" /> Tool error
            </span>
          ) : (
            <span className="flex items-center gap-1 text-emerald-300">
              <CheckIcon className="h-3 w-3" />
              {segment.durationMs ?? 0} ms
            </span>
          )}
        </div>
      </div>

      {segment.content ? (
        <>
          <div className={cn('mt-1.5 text-xs leading-relaxed', segment.status === 'error' ? 'text-rose-200' : 'text-slate-300')}>
            <span className="text-slate-600">→ </span>
            {resultSummary}
          </div>
          <details className="mt-1.5">
            <summary className="w-fit text-[11px] text-slate-500 transition hover:text-slate-300">View raw payload</summary>
            <pre className="scroll-slim mt-1.5 max-h-40 overflow-auto rounded-lg border border-white/[0.08] bg-ink-950/80 p-2.5 font-mono text-[10.5px] leading-relaxed text-slate-400">
              {`args: ${pretty(segment.arguments)}\nresult: ${pretty(segment.content)}`}
            </pre>
          </details>
        </>
      ) : null}
    </div>
  );
}

function pretty(raw: string): string {
  try {
    return JSON.stringify(JSON.parse(raw), null, 2);
  } catch {
    return raw;
  }
}
