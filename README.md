# AI Agent SaaS Starter Kit — Lite (MIT)

**Stream an AI agent with tool calling — and see what it costs. Free, MIT licensed, zero config.**

A compact **Next.js 15** (App Router + TypeScript strict + Tailwind CSS) starter for AI agent products:
a streaming agent loop with tool calling, an OpenAI adapter, a **Demo Simulation Mode** that runs with no API
keys, a safe `calculator` tool, and a credit meter with pure, reusable credit math.

Runs with **zero configuration** — no database, no signup, no API keys. Add one `OPENAI_API_KEY` and the exact
same loop switches to live models. Deploy to Vercel with `next build` as-is.

> **This is the free Lite edition.** The Pro edition ($149) adds the business layer: database-backed metering,
> plan quotas, passwordless auth, dashboards, Anthropic, more tools and Polar billing.
> **[Upgrade to Pro — $149 →](https://buy.polar.sh/polar_cl_vl4gcTXKC1vkJriLz354IZm8V5RwCBeFKnAQo44kYga)**

---

## Demo & screenshots

- **Live demo:** **https://ai-agent-saas-starter-lite.vercel.app/playground** — Demo Simulation Mode, no API key needed.
- **Try it:** open the Playground → click a starter prompt such as `What is 149 * 23?` → the simulator streams a preamble, runs a real `calculator` tool call, and the demo credit meter ticks down from `100` to `98`.

**Landing page** — hero, Playground mock and Lite · MIT badge

![AgentBase Lite landing page](docs/screenshots/landing.png)

**Playground** — `What is 149 * 23?` streamed with a real `calculator` tool call (`−2 credits`, demo wallet at `98 / 100`)

![AgentBase Lite Playground running the calculator tool call](docs/screenshots/playground.png)

---

## Lite vs Pro

Lite is the **agent** — free and genuinely useful. Pro is the **business around it**: the hours nobody wants to
spend on metering, quotas, auth, dashboards and billing.

| What | **Lite — Free (MIT)** | **Pro — $149 (one-time · commercial license)** |
| --- | --- | --- |
| Next.js 15 + TypeScript + Tailwind landing page & playground | ✅ | ✅ |
| Streaming agent loop with multi-step tool calling | ✅ up to 4 steps | ✅ per-plan (4 / 8 / 12) |
| OpenAI adapter (streaming + tool calling, plain `fetch`) | ✅ | ✅ + Anthropic (Claude) adapter |
| Premium model tiers (GPT-4o, Claude Sonnet) | ✅ OpenAI model ids (no plan gate) | ✅ plan-gated tiers + Anthropic |
| **Demo Simulation Mode** (no API key) | ✅ | ✅ |
| Built-in tools | ✅ `calculator` | ✅ + `get_current_time`, `search_knowledge_base`, DB-backed `save_note` |
| Credit math + cost calculator (`src/lib/credits.ts`) | ✅ pure functions | ✅ |
| **Basic credit counter** (browser `localStorage`) | ✅ 100 demo credits / month | – (replaced by DB wallet) |
| **Usage metering → database** (`usage_events`, atomic deduction) | ❌ | ✅ Drizzle + libSQL/Turso |
| **Plan quotas** + 402 upgrade flow + low-balance banners | ❌ | ✅ |
| **Auth**: demo guest, magic links (Resend), GitHub OAuth, hashed sessions | ❌ | ✅ |
| **Dashboard**: credit meter, 14-day chart, usage table, notes | ❌ | ✅ |
| **Polar billing**: checkout sessions, signed webhooks, credit packs, customer portal | ❌ | ✅ |
| Demo billing simulator | ❌ | ✅ |
| Drizzle + libSQL schema, auto-migrations, **Postgres migration guide** | ❌ | ✅ |
| **Vercel/Turso deploy guide** + **GitHub fulfillment guide** | – | ✅ |
| Unit tests (Vitest) | ✅ 28 tests / 4 suites | ✅ 64 tests / 7 suites |
| Launch copy (X, Reddit, Product Hunt) | – | ✅ `LAUNCH_COPY.md` |
| Updates | community | ✅ lifetime (private repo) |
| License | **MIT** | Commercial, single purchaser, unlimited projects |

**Need metering, quotas, auth and Polar billing already wired?**
👉 **[Get the Pro edition — $149](https://buy.polar.sh/polar_cl_vl4gcTXKC1vkJriLz354IZm8V5RwCBeFKnAQo44kYga)**
*(7-day no-questions refund · instant access · lifetime updates)*

---

## 5-minute quick start

**Requirements:** Node.js 20.9+ (or 22.12+).

```bash
# 1. Install dependencies
npm install

# 2. (Optional) copy the env file — the app works with an empty .env.local too
cp .env.example .env.local

# 3. Start the dev server
npm run dev
```

Open <http://localhost:3000>:

1. Click **“Open the Playground”**.
2. Ask `What is 149 * 23?` — watch the streamed reply, the real **calculator tool call**, and the demo credit
   meter drop from `100` to `98` (two inference steps, −1 credit each).
3. Ask `What can you do?` to see the Demo Simulation Mode greeting, or add `OPENAI_API_KEY` to `.env.local`
   and restart to chat with GPT-4o mini / GPT-4o through the same loop.

No database, no migrations, no login. The only browser state is the demo wallet under
`localStorage['agentbase-lite-wallet-v1']`, which resets every UTC calendar month (or with the **Reset** link).

### Useful commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the dev server |
| `npm run build` / `npm start` | Production build / serve |
| `npm run typecheck` | `tsc --noEmit` (strict) |
| `npm test` | Run all Vitest suites (28 tests) |
| `npm run test:watch` | Watch mode |

---

## Deploy to Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/wjdtpgns2025-a11y/ai-agent-saas-starter-lite)

1. Push this repo to GitHub (or fork [wjdtpgns2025-a11y/ai-agent-saas-starter-lite](https://github.com/wjdtpgns2025-a11y/ai-agent-saas-starter-lite)).
2. Import it in Vercel — the Next.js preset is detected automatically (`next build`).
3. (Optional) add environment variables in **Project → Settings → Environment Variables**:
   `OPENAI_API_KEY`, `NEXT_PUBLIC_APP_NAME`. With no variables the deployed demo runs in Demo Simulation Mode.
4. Deploy. That's it — no database, storage or serverless caveats.

> Tip: once you deploy your own copy, update the live-demo link at the top of this README and the Vercel button's `repository-url` to point at your fork.

---

## How it works

```
Browser ──POST /api/chat──▶ 1. Validate body (zod)
                             2. Resolve runtime: OpenAI (key set) or Demo Simulator
                             3. runAgentLoop()
                                  ├─ provider.stream() ──▶ text deltas (SSE)
                                  ├─ tool_call(s) ──▶ calculator ──▶ tool_result
                                  ├─ usage ──▶ cost & credits per step ──▶ SSE usage event
                                  └─ repeat until final answer / max steps (4)
Browser ◀── SSE ── 4. Playground deducts credits from the demo wallet & renders tool cards
```

### Agent loop (`src/lib/agent/loop.ts`)

* Streams one provider step: text deltas, tool calls and token usage.
* Reports every step through `onUsage` — tool-request steps are billed too.
* Executes each requested tool safely (argument parsing, error capture, output cap), appends the result
  and runs another step until the model answers without tools or `maxSteps` is reached.
* Handles abort signals, provider errors, `max_steps` and `max_tokens` stop reasons.

### Providers

| Provider | Model id | API key | What it does |
| --- | --- | --- | --- |
| **Simulated** (default) | `simulated-agent` | none | Scripted agent: detects math prompts, streams a preamble, requests a real `calculator` tool call, composes the final answer from the tool result. Reports realistic token usage so the credit meter runs identically. |
| **OpenAI** | `gpt-4o-mini`, `gpt-4o` | `OPENAI_API_KEY` | Chat Completions with streaming, tool calling and `stream_options.include_usage`. Plain typed `fetch` — point `OPENAI_BASE_URL` at any OpenAI-compatible endpoint. |

Add a provider by implementing `ProviderAdapter` (`src/lib/agent/types.ts`) — see `providers/openai.ts` as the template —
and registering it in `providers/index.ts`.

### Credit math (`src/lib/credits.ts`)

* **1 credit = $0.005** of model usage at list price (`CREDITS_PER_USD = 200`), minimum 1 credit per inference step.
* Model prices per 1M tokens live in `src/lib/agent/models.ts`.
* `estimateRequestCredits()` — pre-flight estimate capped at 512 output tokens.
* `getCreditSnapshot()` / `evaluateCreditGate()` — remaining balance and the pre-flight gate (`ok` / `limit_reached` /
  `insufficient_credits`) that drives the upgrade banner.
* `applyCreditDeduction()` — pure reducer used by the browser wallet; caps at the balance so it never goes negative and
  rolls over on the UTC calendar month.

In the Lite edition the wallet lives in the browser (perfect for a stateless demo). In Pro the same pure rules are
wrapped in a Drizzle transaction that inserts a `usage_events` row and updates the user's balance together.

### SSE event contract (`src/lib/agent/stream-events.ts`)

`POST /api/chat` returns `text/event-stream`, one JSON object per `data:` line:

`meta` → `step` → `text_delta` / `tool_call` / `tool_result` / `usage` → … → `done` (or `error` then `done`).

### Demo Simulation Mode

When `OPENAI_API_KEY` is unset (or `AI_DEMO_MODE=true`), `resolveAgentRuntime()` wires the simulated provider. The
agent loop, tool executor and credit math are **identical** to live models — only the provider differs. That means the
deployed demo works for anyone with no keys, and reviewers can read every event.

---

## Environment variables

Everything is optional for the demo. Copy `.env.example` → `.env.local`.

| Variable | Required | Description |
| --- | --- | --- |
| `NEXT_PUBLIC_APP_NAME` | – | Brand name shown across the UI (default `AgentBase Lite`). |
| `OPENAI_API_KEY` | – | Enables live OpenAI models. Without it the app runs the Demo Simulator. |
| `OPENAI_BASE_URL` | – | Optional override for OpenAI-compatible endpoints (e.g. proxies, local LLMs). |
| `AI_DEMO_MODE` | – | `true` forces the simulator even with a key; `false` disables the no-key fallback. |

---

## Customizing

### Brand & copy

* Brand name: `NEXT_PUBLIC_APP_NAME`.
* Colours: `brand.*` / `ink.*` in `tailwind.config.ts`; the logo mark is `LogoMark` in `src/components/icons.tsx`.
* Landing page copy, comparison table and FAQ: `src/app/page.tsx`.
* Pro checkout link and price label: `PRO_UPGRADE_URL` / `PRO_PRICE_LABEL` in `src/lib/config.ts`.

### Models & prices

Edit `MODELS` in `src/lib/agent/models.ts` — provider, API model name, `$ / 1M tokens`, context window, max output tokens.
Add a model id and it appears in the Playground selector automatically.

### Tools

Add an entry to `TOOLS` in `src/lib/agent/tools.ts`: a JSON-Schema `parameters` object and an async `execute(args, ctx)`.
`calculator` is a safe recursive-descent evaluator (no `eval`, no `Function`) and a good template.

### Credit allowance & step limit

`FREE_MONTHLY_GRANT` and `FREE_MAX_STEPS` in `src/lib/credits.ts`.

---

## Tests & verification

```bash
npm run typecheck   # tsc --noEmit — clean
npm test            # 4 files, 28 tests — all green
npm run build       # next build — clean production build
```

| Suite | Covers |
| --- | --- |
| `tests/credits.test.ts` (16) | Cost math, credit conversion & 1-credit minimum, pre-flight estimate, UTC period rollover, wallet normalization, snapshot, quota gate (`ok` / `limit_reached` / `insufficient_credits`), capping deduction |
| `tests/tools.test.ts` (3) | Safe math evaluator precedence & rejection of unsafe input, tool argument parsing |
| `tests/agent-loop.test.ts` (6) | Simulated provider end-to-end: calculator tool call → result → final answer, greeting text path, `max_steps`, unknown tool errors, provider failure, abort |
| `tests/openai-provider.test.ts` (3) | OpenAI message mapping, streaming text + usage parsing, streamed tool-call accumulation |

---

## Project structure

```
├── src/
│   ├── app/
│   │   ├── page.tsx                 Landing page (hero, features, Lite vs Pro, Pro CTA, FAQ)
│   │   ├── playground/page.tsx      Demo playground shell
│   │   ├── api/chat/route.ts        SSE agent endpoint (stateless)
│   │   ├── layout.tsx · globals.css · icon.svg · not-found.tsx
│   ├── components/
│   │   ├── playground/Playground.tsx  Streaming chat, tool cards, demo credit wallet
│   │   ├── landing/LandingNav.tsx
│   │   ├── ui/MarkdownLite.tsx      Tiny zero-dependency Markdown renderer
│   │   └── icons.tsx
│   └── lib/
│       ├── agent/
│       │   ├── loop.ts              Streaming multi-step agent loop + usage hook
│       │   ├── models.ts            Model catalogue + per-1M-token prices
│       │   ├── tools.ts             Safe calculator tool + executors
│       │   ├── service.ts           System prompt + playground config
│       │   ├── stream-events.ts     SSE event contract (shared client/server types)
│       │   ├── types.ts
│       │   └── providers/{openai,simulated,index}.ts
│       ├── credits.ts               Pure credit math + browser wallet rules
│       ├── config.ts                App name, Pro link, AI mode flags
│       └── utils.ts
├── tests/                           Vitest suites (node environment)
├── .env.example
├── LICENSE                          MIT
└── README.md
```

---

## What's not included (on purpose)

* **No database / auth / billing.** Lite is stateless so it deploys to Vercel unchanged. Pro adds Drizzle + libSQL/Turso,
  passwordless auth, plan quotas, a usage dashboard and Polar checkout/webhooks/customer portal.
* **No Anthropic adapter in Lite.** OpenAI + the simulator are included; Anthropic is a Pro feature.
* **Client-side wallet.** The demo credit counter lives in `localStorage` — it is a UX scaffold, not a security boundary.
  Pro moves balances into a database transaction.
* **No streaming abort persistence.** Aborting a run still counts completed steps already streamed.

---

## License

MIT — see [`LICENSE`](LICENSE). Use it, modify it and ship it in personal or commercial projects.

Looking for the full business layer — metering, quotas, auth, dashboards and Polar billing?
**[Upgrade to Pro ($149) →](https://buy.polar.sh/polar_cl_vl4gcTXKC1vkJriLz354IZm8V5RwCBeFKnAQo44kYga)**
