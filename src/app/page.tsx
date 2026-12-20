import Link from 'next/link';
import { getAppName, isAiDemoMode, PRO_PRICE_LABEL, PRO_PRODUCT_NAME, PRO_UPGRADE_URL } from '@/lib/config';
import { FREE_MAX_STEPS, FREE_MONTHLY_GRANT } from '@/lib/credits';
import { LandingNav } from '@/components/landing/LandingNav';
import {
  ArrowRightIcon,
  BoltIcon,
  ChartBarIcon,
  CheckIcon,
  ChevronDownIcon,
  CreditCardIcon,
  KeyIcon,
  LogoMark,
  ShieldIcon,
  SparklesIcon,
  TerminalIcon,
  WrenchIcon,
  XIcon,
} from '@/components/icons';
import { cn } from '@/lib/utils';

const FEATURES = [
  {
    icon: TerminalIcon,
    title: 'Streaming agent loop with tool calling',
    description:
      'A multi-step loop that streams tokens, executes the tools the model requests, feeds the results back and repeats until the model answers.',
  },
  {
    icon: SparklesIcon,
    title: 'OpenAI adapter — or zero-config demo',
    description:
      'Plain typed fetch for OpenAI Chat Completions (streaming + tool calling). No API key? Demo Simulation Mode streams a scripted agent with a real tool call.',
  },
  {
    icon: WrenchIcon,
    title: 'Safe calculator tool',
    description:
      'A recursive-descent math evaluator for + - * / % ^ and parentheses — no eval, no Function, no dependency. A clean template for your own tools.',
  },
  {
    icon: ChartBarIcon,
    title: 'Credit math you can reuse',
    description:
      'Cost per step from per-1M-token prices, credits at 1 credit = $0.005 with a 1-credit minimum, a pre-flight estimate and a pure wallet reducer.',
  },
  {
    icon: ShieldIcon,
    title: 'Basic credit counter & quota gate',
    description:
      `A browser-side wallet with ${FREE_MONTHLY_GRANT} demo credits a month (UTC rollover), a pre-flight gate and an upgrade prompt when the balance runs out.`,
  },
  {
    icon: BoltIcon,
    title: 'MIT licensed · deploys to Vercel as-is',
    description:
      'No database, no auth vendor, no billing SDK — `next build` produces a stateless app you can deploy to Vercel with one click and rebrand in minutes.',
  },
];

const STEPS = [
  {
    number: '01',
    title: 'Gate',
    description:
      'Estimate the run’s credits from prompt size and model prices, then block with an upgrade prompt if the demo wallet can’t cover it.',
  },
  {
    number: '02',
    title: 'Agent loop',
    description:
      'Stream deltas from GPT or the built-in simulator, execute any requested tool calls, feed the results back and repeat up to the step limit.',
  },
  {
    number: '03',
    title: 'Meter',
    description:
      'After every step, compute tokens, estimated cost and credits deducted, and update the credit meter in real time.',
  },
  {
    number: '04',
    title: 'Go Pro',
    description:
      'The Pro kit replaces the browser wallet with database-backed metering, quotas, passwordless auth, dashboards and Polar billing webhooks.',
  },
];

type CellValue = string | boolean;

const COMPARISON: Array<{ label: string; lite: CellValue; pro: CellValue }> = [
  { label: 'Next.js 15 + TypeScript + Tailwind landing page & playground', lite: true, pro: true },
  { label: 'Streaming agent loop with multi-step tool calling', lite: 'Up to 4 steps', pro: 'Per-plan (4 / 8 / 12)' },
  { label: 'OpenAI adapter (streaming + tool calling)', lite: true, pro: true },
  { label: 'Anthropic (Claude) adapter & plan-gated premium tiers', lite: false, pro: true },
  { label: 'Demo Simulation Mode (no API key)', lite: true, pro: true },
  { label: 'Built-in tools', lite: 'calculator', pro: 'calculator, time, knowledge search, DB notes' },
  { label: 'Credit math + cost calculator (pure functions)', lite: true, pro: true },
  { label: 'Basic credit counter (browser localStorage)', lite: true, pro: false },
  { label: 'Usage metering → database (usage_events, atomic deduction)', lite: false, pro: true },
  { label: 'Plan quotas, 402 upgrade flow, low-balance banners', lite: false, pro: true },
  { label: 'Auth: demo guest, magic links, GitHub OAuth, hashed sessions', lite: false, pro: true },
  { label: 'Dashboard: credit meter, 14-day chart, usage table, notes', lite: false, pro: true },
  { label: 'Polar billing: checkout, signed webhooks, credit packs, customer portal', lite: false, pro: true },
  { label: 'Drizzle + libSQL/Turso schema, auto-migrations, Postgres migration guide', lite: false, pro: true },
  { label: 'Vercel/Turso deploy guide + GitHub fulfillment guide', lite: false, pro: true },
  { label: 'Unit tests (Vitest)', lite: 'Core suites', pro: '64 tests · 7 suites' },
  { label: 'License', lite: 'MIT', pro: 'Commercial · single purchaser' },
  { label: 'Updates', lite: 'Community', pro: 'Lifetime (private repo)' },
];

const FAQ_ITEMS = [
  {
    question: 'Do I need API keys to try the demo?',
    answer:
      'No. The Playground runs in Demo Simulation Mode with an empty .env: a scripted agent streams a reply, makes a real calculator tool call and deducts real credits from your demo wallet. Add OPENAI_API_KEY and the exact same loop switches to GPT-4o mini or GPT-4o.',
  },
  {
    question: 'What exactly is included in the free Lite edition?',
    answer:
      'The agent itself: a Next.js 15 + TypeScript app with a landing page, streaming playground, multi-step agent loop, OpenAI adapter, Demo Simulation Mode, safe calculator tool, pure credit math and a browser-side credit counter — MIT licensed.',
  },
  {
    question: 'What does the Pro edition add?',
    answer:
      'The business layer: database-backed token/credit metering (Drizzle + libSQL/Turso), plan quotas with a 402 upgrade gate, passwordless auth, a usage dashboard, Anthropic + premium models, more tools, Polar checkout/webhooks/customer portal, Postgres migration and deploy guides, and 64 tests — under a commercial license with lifetime updates.',
  },
  {
    question: 'How are credits calculated?',
    answer:
      '1 credit equals $0.005 of model usage at list price, with a minimum of 1 credit per inference step. After every step the app computes input tokens, output tokens, estimated cost and credits deducted from the per-1M-token prices in src/lib/agent/models.ts.',
  },
  {
    question: 'Where does the credit counter live in Lite?',
    answer:
      'In the browser (localStorage) for the demo — reset it any time from the Playground. That keeps Lite stateless and Vercel-ready. Pro moves the same rules into a database transaction so balances cannot be edited by the client.',
  },
  {
    question: 'Can I use Lite commercially?',
    answer:
      'Yes. Lite is MIT licensed — use it, modify it and ship it in personal or commercial projects. The Pro edition is a separate commercial single-purchaser license with unlimited projects and lifetime updates.',
  },
];

function Cell({ value }: { value: CellValue }) {
  if (typeof value === 'string') return <span className="text-slate-200">{value}</span>;
  return value ? (
    <CheckIcon className="mx-auto h-4 w-4 text-emerald-400" />
  ) : (
    <XIcon className="mx-auto h-4 w-4 text-slate-600" />
  );
}

function HeroMock() {
  return (
    <div className="relative">
      <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-tr from-brand-500/25 via-violet-500/10 to-transparent blur-2xl" />
      <div className="overflow-hidden rounded-2xl border border-white/10 bg-ink-900/90 shadow-2xl shadow-black/50 backdrop-blur">
        <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full bg-rose-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-amber-400/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-emerald-400/70" />
          </div>
          <div className="flex items-center gap-2 text-xs text-slate-400">
            <SparklesIcon className="h-3.5 w-3.5 text-brand-300" />
            Playground
            <span className="rounded-full bg-brand-500/15 px-2 py-0.5 text-[10px] font-medium text-brand-200">Demo Simulation</span>
          </div>
          <div className="w-10" />
        </div>

        <div className="space-y-3.5 p-5 text-sm">
          <div className="flex justify-end">
            <div className="max-w-[80%] rounded-2xl rounded-br-md bg-brand-500 px-3.5 py-2.5 text-white shadow-lg shadow-brand-500/20">
              What is 149 × 23?
            </div>
          </div>

          <div className="max-w-[92%] space-y-2.5">
            <div className="rounded-2xl rounded-bl-md border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-slate-200">
              Let me calculate that with the calculator.
            </div>
            <div className="rounded-xl border border-brand-400/25 bg-brand-500/[0.08] px-3.5 py-2.5">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="flex items-center gap-1.5 font-medium text-brand-200">
                  <WrenchIcon className="h-3.5 w-3.5" />
                  calculator
                </span>
                <span className="flex items-center gap-1 text-emerald-300">
                  <CheckIcon className="h-3 w-3" /> 12 ms
                </span>
              </div>
              <div className="mt-1.5 font-mono text-[11px] leading-relaxed text-slate-400">
                <span className="text-slate-500">in&nbsp;&nbsp;</span> {'{ "expression": "149 * 23" }'}
                <br />
                <span className="text-slate-500">out </span> {'{ "expression": "149 * 23", "result": 3427 }'}
              </div>
            </div>
            <div className="rounded-2xl rounded-bl-md border border-white/[0.08] bg-white/[0.04] px-3.5 py-2.5 text-slate-200">
              The result is <strong className="font-semibold text-white">3,427</strong>. I evaluated{' '}
              <code className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[12px] text-brand-200">149 * 23</code> with the
              calculator tool.
              <span className="ml-0.5 inline-block h-4 w-2 translate-y-0.5 animate-pulse-dot bg-slate-300" />
            </div>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 pl-1 font-mono text-[11px] text-slate-500">
              <span>2 steps</span>
              <span className="text-slate-600">·</span>
              <span>1,240 in / 380 out tok</span>
              <span className="text-slate-600">·</span>
              <span>$0.00078</span>
              <span className="rounded-full bg-amber-400/10 px-2 py-0.5 font-sans font-medium text-amber-300">−2 credits</span>
            </div>
          </div>
        </div>

        <div className="border-t border-white/[0.08] bg-white/[0.02] px-5 py-3.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-400">Demo credits remaining</span>
            <span className="font-mono text-slate-200">
              98 <span className="text-slate-500">/ {FREE_MONTHLY_GRANT}</span>
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div className="h-full w-[98%] rounded-full bg-gradient-to-r from-brand-400 to-violet-400" />
          </div>
        </div>
      </div>

      <div className="absolute -bottom-5 -left-4 hidden w-52 rounded-xl border border-white/10 bg-ink-850/95 p-3.5 shadow-xl shadow-black/40 backdrop-blur sm:block">
        <div className="flex items-center gap-2 text-[11px] font-medium uppercase tracking-wider text-slate-500">
          <ChartBarIcon className="h-3.5 w-3.5 text-emerald-300" />
          step usage
        </div>
        <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 font-mono text-[11px]">
          <span className="text-slate-500">input_tokens</span>
          <span className="text-right text-slate-200">1,240</span>
          <span className="text-slate-500">output_tokens</span>
          <span className="text-right text-slate-200">380</span>
          <span className="text-slate-500">estimated_cost</span>
          <span className="text-right text-slate-200">0.00078</span>
          <span className="text-slate-500">credits_deducted</span>
          <span className="text-right text-amber-300">2</span>
        </div>
      </div>
    </div>
  );
}

export default function LandingPage() {
  const appName = getAppName();
  const demoMode = isAiDemoMode();

  return (
    <div className="relative min-h-screen overflow-x-hidden">
      <LandingNav appName={appName} />

      {/* ── Hero ─────────────────────────────────────────────── */}
      <section className="relative">
        <div className="bg-hero-glow absolute inset-0 -z-10" />
        <div className="bg-grid absolute inset-0 -z-10 [mask-image:radial-gradient(70%_60%_at_50%_0%,black,transparent)]" />

        <div className="mx-auto grid max-w-6xl items-center gap-14 px-4 pb-20 pt-16 sm:px-6 lg:grid-cols-[1.05fr_1fr] lg:pb-28 lg:pt-24">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-1 text-xs text-emerald-200">
              <span className="relative flex h-1.5 w-1.5">
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
                <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
              </span>
              Free Lite edition · MIT licensed
            </div>

            <h1 className="mt-6 text-4xl font-semibold leading-[1.08] tracking-tight text-white sm:text-5xl lg:text-[3.4rem]">
              An AI agent starter
              <br />
              <span className="bg-gradient-to-r from-brand-300 via-violet-300 to-teal-200 bg-clip-text text-transparent">
                you can actually ship.
              </span>
            </h1>

            <p className="mt-5 max-w-xl text-[17px] leading-relaxed text-slate-400">
              {appName} is a free Next.js 15 + TypeScript starter for streaming AI agents with tool calling, Demo Simulation
              Mode and a credit meter. It runs with zero configuration — then upgrade to Pro when you need metering,
              quotas, auth and Polar billing.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <Link
                href="/playground"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-brand-500 px-5 text-[15px] font-semibold text-white shadow-xl shadow-brand-500/25 transition hover:bg-brand-400"
              >
                Open the Playground
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <a
                href={PRO_UPGRADE_URL}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/15 bg-white/[0.04] px-5 text-[15px] font-medium text-white transition hover:border-white/25 hover:bg-white/[0.08]"
              >
                Upgrade to Pro — {PRO_PRICE_LABEL}
                <ArrowRightIcon className="h-4 w-4" />
              </a>
            </div>

            <ul className="mt-7 flex flex-wrap gap-x-5 gap-y-2 text-[13px] text-slate-400">
              {[
                'No signup, no database, no API key needed',
                demoMode ? 'Demo Simulation Mode is on right now' : 'Connected to live OpenAI models',
                'MIT license · deploy to Vercel in minutes',
              ].map((item) => (
                <li key={item} className="flex items-center gap-1.5">
                  <CheckIcon className="h-3.5 w-3.5 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>
          </div>

          <HeroMock />
        </div>
      </section>

      {/* ── Use-case strip ───────────────────────────────────── */}
      <section className="border-y border-white/5 bg-white/[0.015]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-3 gap-y-2 px-4 py-6 text-center text-[13px] text-slate-500 sm:px-6">
          <span className="mr-1 text-slate-400">A clean base for</span>
          {['support agents', 'research copilots', 'internal tools', 'coding assistants', 'sales outreach bots'].map((label) => (
            <span key={label} className="rounded-full border border-white/[0.08] bg-white/[0.03] px-3 py-1 text-slate-300">
              {label}
            </span>
          ))}
        </div>
      </section>

      {/* ── Features ─────────────────────────────────────────── */}
      <section id="features" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-20 sm:px-6 lg:py-24">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">What’s in the free edition</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
            The agent, done properly. For free.
          </h2>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
            Lite is not a crippled demo — it is the core agent loop, streaming UI, tool calling and credit math, typed, tested
            and ready to deploy. The business layer is what Pro adds.
          </p>
        </div>

        <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((feature) => (
            <div
              key={feature.title}
              className="group rounded-2xl border border-white/[0.08] bg-white/[0.025] p-6 transition hover:border-brand-400/30 hover:bg-white/[0.04]"
            >
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-brand-500/[0.12] text-brand-300 ring-1 ring-inset ring-brand-400/20">
                <feature.icon className="h-5 w-5" />
              </div>
              <h3 className="mt-4 text-[15px] font-semibold text-white">{feature.title}</h3>
              <p className="mt-2 text-sm leading-relaxed text-slate-400">{feature.description}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────────── */}
      <section id="how-it-works" className="relative scroll-mt-24 border-y border-white/5 bg-ink-900/50">
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="grid gap-12 lg:grid-cols-[1fr_1.05fr] lg:items-center">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">Under the hood</p>
              <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
                From prompt to credit deduction in four steps
              </h2>
              <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
                Every request walks the same pipeline — and every step is observable. Open the Playground and watch tool calls,
                tokens and credits stream in live.
              </p>

              <div className="mt-8 space-y-5">
                {STEPS.map((step) => (
                  <div key={step.number} className="flex gap-4">
                    <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-brand-400/25 bg-brand-500/10 font-mono text-xs font-semibold text-brand-200">
                      {step.number}
                    </div>
                    <div>
                      <h3 className="text-[15px] font-semibold text-white">{step.title}</h3>
                      <p className="mt-1 text-sm leading-relaxed text-slate-400">{step.description}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="overflow-hidden rounded-2xl border border-white/10 bg-ink-950/90 shadow-2xl shadow-black/40">
              <div className="flex items-center justify-between border-b border-white/[0.08] px-4 py-3">
                <span className="flex items-center gap-2 font-mono text-xs text-slate-400">
                  <TerminalIcon className="h-3.5 w-3.5 text-brand-300" />
                  POST /api/chat · stream
                </span>
                <span className="rounded-full bg-emerald-400/10 px-2 py-0.5 font-mono text-[10px] text-emerald-300">text/event-stream</span>
              </div>
              <pre className="scroll-slim overflow-x-auto p-4 font-mono text-[11.5px] leading-relaxed text-slate-300">
                {`data: {"type":"meta","demoMode":true,"model":"simulated-agent",
       "provider":"simulated","maxSteps":${FREE_MAX_STEPS}}

data: {"type":"tool_call","step":1,"name":"calculator",
       "arguments":"{\\"expression\\":\\"149 * 23\\"}"}

data: {"type":"tool_result","step":1,"name":"calculator",
       "content":"{...\\"result\\":3427}","durationMs":12}

data: {"type":"usage","step":1,"inputTokens":612,"outputTokens":38,
       "costUsd":0.0001146,"creditsDeducted":1}

data: {"type":"text_delta","step":2,"text":"The result is 3,427."}

data: {"type":"done","steps":2,"creditsDeducted":2,"stopReason":"end_turn"}`}
              </pre>
              <div className="border-t border-white/[0.08] bg-white/[0.02] px-4 py-3 font-mono text-[11px] text-slate-500">
                <span className="text-slate-400">credit meter</span> ← deducted in the browser · Pro writes usage_events in a transaction
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* ── Comparison ───────────────────────────────────────── */}
      <section id="compare" className="mx-auto max-w-5xl scroll-mt-24 px-4 py-20 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">Lite vs Pro</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">What you get for free — and what Pro adds</h2>
          <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
            Lite is the agent. Pro is the business around it: metering in a database, quotas, auth, dashboards and Polar billing.
          </p>
        </div>

        <div className="mt-10 overflow-x-auto rounded-2xl border border-white/10 bg-white/[0.02]">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-white/[0.08] text-left">
                <th className="px-5 py-4 font-medium text-slate-400">What’s included</th>
                <th className="w-[20%] px-5 py-4 text-center">
                  <span className="font-semibold text-emerald-300">Lite</span>
                  <div className="mt-0.5 text-xs font-normal text-slate-500">Free · MIT</div>
                </th>
                <th className="w-[20%] bg-brand-500/[0.04] px-5 py-4 text-center">
                  <span className="font-semibold text-brand-200">Pro</span>
                  <div className="mt-0.5 text-xs font-normal text-slate-500">{PRO_PRICE_LABEL} · one-time</div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {COMPARISON.map((row) => (
                <tr key={row.label} className="transition hover:bg-white/[0.02]">
                  <td className="px-5 py-3.5 text-slate-300">{row.label}</td>
                  <td className="px-5 py-3.5 text-center text-sm">
                    <Cell value={row.lite} />
                  </td>
                  <td className="bg-brand-500/[0.04] px-5 py-3.5 text-center text-sm">
                    <Cell value={row.pro} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Pro CTA ──────────────────────────────────────────── */}
      <section id="pro" className="relative scroll-mt-24 border-y border-white/5 bg-ink-900/40">
        <div className="bg-hero-glow pointer-events-none absolute inset-0 -z-10 opacity-60" />
        <div className="mx-auto max-w-6xl px-4 py-20 sm:px-6 lg:py-24">
          <div className="mx-auto max-w-2xl text-center">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">Pro edition</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              Ready to sell? Take the whole business layer.
            </h2>
            <p className="mt-4 text-[15px] leading-relaxed text-slate-400">
              {PRO_PRODUCT_NAME} adds the parts that take weeks: database-backed metering, quotas, auth, dashboards, Anthropic,
              Polar billing and deploy guides — with 64 passing tests and lifetime updates.
            </p>
          </div>

          <div className="mx-auto mt-12 max-w-lg rounded-3xl border border-brand-400/30 bg-gradient-to-b from-brand-500/[0.12] to-white/[0.02] p-7 shadow-2xl shadow-black/30">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-semibold text-white">AI Agent SaaS Starter Kit — Pro</h3>
                <p className="mt-1 text-sm text-slate-400">Commercial license · unlimited projects · lifetime updates</p>
              </div>
              <div className="text-right">
                <div className="text-3xl font-semibold tracking-tight text-white">{PRO_PRICE_LABEL}</div>
                <div className="text-xs text-slate-500">one-time</div>
              </div>
            </div>

            <ul className="mt-6 space-y-2.5 text-sm text-slate-300">
              {[
                'DB-backed token & credit metering (atomic deduction, usage_events)',
                'Plan quotas, 402 upgrade flow, low-balance banners',
                'OpenAI + Anthropic adapters and premium model tiers',
                'Passwordless auth: demo guests, magic links, GitHub OAuth',
                'Full dashboard: credit meter, 14-day chart, usage table, notes',
                'Polar checkout, signed webhooks, credit packs & customer portal',
                'Postgres migration, Vercel/Turso deploy & GitHub fulfillment guides',
                '64 Vitest tests · 7 days no-questions refund',
              ].map((item) => (
                <li key={item} className="flex items-start gap-2">
                  <CheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                  {item}
                </li>
              ))}
            </ul>

            <a
              href={PRO_UPGRADE_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="mt-7 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-5 text-[15px] font-semibold text-white shadow-xl shadow-brand-500/25 transition hover:bg-brand-400"
            >
              <CreditCardIcon className="h-5 w-5" />
              Upgrade to Pro — {PRO_PRICE_LABEL}
            </a>
            <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
              <KeyIcon className="h-3.5 w-3.5" />
              Secure checkout by Polar · instant access · 7-day refund
            </p>
          </div>
        </div>
      </section>

      {/* ── FAQ ──────────────────────────────────────────────── */}
      <section id="faq" className="mx-auto max-w-3xl scroll-mt-24 px-4 py-20 sm:px-6">
        <div className="text-center">
          <p className="text-xs font-semibold uppercase tracking-[0.18em] text-brand-300">FAQ</p>
          <h2 className="mt-3 text-3xl font-semibold tracking-tight text-white sm:text-4xl">Questions, answered</h2>
        </div>
        <div className="mt-10 divide-y divide-white/[0.08] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025]">
          {FAQ_ITEMS.map((item) => (
            <details key={item.question} className="group">
              <summary className="flex items-center justify-between gap-4 px-5 py-4 text-left text-[15px] font-medium text-slate-100 transition hover:bg-white/[0.03]">
                {item.question}
                <ChevronDownIcon className="h-4 w-4 shrink-0 text-slate-500 transition group-open:rotate-180" />
              </summary>
              <div className="px-5 pb-5 text-sm leading-relaxed text-slate-400">{item.answer}</div>
            </details>
          ))}
        </div>
      </section>

      {/* ── Final CTA ────────────────────────────────────────── */}
      <section className="mx-auto max-w-6xl px-4 pb-24 sm:px-6">
        <div className="relative overflow-hidden rounded-3xl border border-brand-400/25 bg-gradient-to-br from-brand-600/30 via-ink-850 to-violet-600/20 px-6 py-14 text-center sm:px-12">
          <div className="bg-grid pointer-events-none absolute inset-0 opacity-40 [mask-image:radial-gradient(60%_60%_at_50%_40%,black,transparent)]" />
          <div className="relative">
            <LogoMark className="mx-auto h-12 w-12" />
            <h2 className="mt-5 text-3xl font-semibold tracking-tight text-white sm:text-4xl">
              See your first metered agent run in under a minute
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-[15px] text-slate-300">
              No signup, no database, no API key. Open the Playground, ask a question, watch the calculator tool call and the
              credit meter — then upgrade to Pro when you’re ready to charge customers.
            </p>
            <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
              <Link
                href="/playground"
                className="inline-flex h-12 items-center gap-2 rounded-xl bg-white px-6 text-[15px] font-semibold text-ink-950 shadow-xl transition hover:bg-slate-100"
              >
                Open the Playground
                <ArrowRightIcon className="h-4 w-4" />
              </Link>
              <a
                href={PRO_UPGRADE_URL}
                target="_blank"
                rel="noreferrer noopener"
                className="inline-flex h-12 items-center gap-2 rounded-xl border border-white/20 bg-white/5 px-6 text-[15px] font-medium text-white transition hover:bg-white/10"
              >
                Upgrade to Pro — {PRO_PRICE_LABEL}
              </a>
            </div>
          </div>
        </div>
      </section>

      {/* ── Footer ───────────────────────────────────────────── */}
      <footer className="border-t border-white/5">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-4 py-8 text-sm text-slate-500 sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5">
            <LogoMark className="h-6 w-6" />
            <span className="font-medium text-slate-300">{appName}</span>
            <span className="text-slate-600">·</span>
            <span>
              © {new Date().getFullYear()} {appName} · MIT License
            </span>
          </div>
          <div className="flex items-center gap-5 text-xs">
            <a href="#features" className="transition hover:text-slate-300">
              Features
            </a>
            <Link href="/playground" className="transition hover:text-slate-300">
              Playground
            </Link>
            <a
              href={PRO_UPGRADE_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="transition hover:text-slate-300"
            >
              Upgrade to Pro ({PRO_PRICE_LABEL})
            </a>
          </div>
        </div>
      </footer>
    </div>
  );
}
