import Link from 'next/link';
import { ArrowRightIcon, LogoMark } from '@/components/icons';
import { Playground } from '@/components/playground/Playground';
import { getPlaygroundConfig } from '@/lib/agent/service';
import { getAppName, PRO_PRICE_LABEL, PRO_UPGRADE_URL } from '@/lib/config';

export const dynamic = 'force-dynamic';

export default function PlaygroundPage() {
  const config = getPlaygroundConfig();
  const appName = getAppName();

  return (
    <div className="relative min-h-screen">
      <div className="bg-hero-glow pointer-events-none absolute inset-x-0 top-0 -z-10 h-[420px] opacity-70" />

      <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <LogoMark className="h-8 w-8" />
            <span className="text-[15px] font-semibold tracking-tight text-white">{appName}</span>
            <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
              Lite · MIT
            </span>
          </Link>

          <div className="flex items-center gap-2.5">
            <Link href="/" className="hidden rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:text-white sm:block">
              Back to overview
            </Link>
            <a
              href={PRO_UPGRADE_URL}
              target="_blank"
              rel="noreferrer noopener"
              className="inline-flex items-center gap-1.5 rounded-lg border border-brand-400/30 bg-brand-500/15 px-3.5 py-2 text-sm font-medium text-brand-100 transition hover:bg-brand-500/25"
            >
              Upgrade to Pro ({PRO_PRICE_LABEL})
              <ArrowRightIcon className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
        <Playground config={config} />
      </main>
    </div>
  );
}
