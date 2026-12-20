import Link from 'next/link';
import { ArrowRightIcon, LogoMark } from '@/components/icons';
import { PRO_PRICE_LABEL, PRO_UPGRADE_URL } from '@/lib/config';

export function LandingNav({ appName }: { appName: string }) {
  return (
    <header className="sticky top-0 z-40 border-b border-white/5 bg-ink-950/80 backdrop-blur-xl">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2.5">
          <LogoMark className="h-8 w-8" />
          <span className="text-[15px] font-semibold tracking-tight text-white">{appName}</span>
          <span className="rounded-full border border-emerald-400/25 bg-emerald-400/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
            Lite · MIT
          </span>
        </Link>

        <nav className="hidden items-center gap-7 text-sm text-slate-300 md:flex">
          <a href="#features" className="transition hover:text-white">
            Features
          </a>
          <a href="#compare" className="transition hover:text-white">
            Lite vs Pro
          </a>
          <a href="#pro" className="transition hover:text-white">
            Pro
          </a>
        </nav>

        <div className="flex items-center gap-2.5">
          <a
            href={PRO_UPGRADE_URL}
            target="_blank"
            rel="noreferrer noopener"
            className="hidden rounded-lg px-3 py-2 text-sm text-slate-300 transition hover:text-white sm:block"
          >
            Upgrade to Pro ({PRO_PRICE_LABEL})
          </a>
          <Link
            href="/playground"
            className="inline-flex items-center gap-1.5 rounded-lg bg-brand-500 px-3.5 py-2 text-sm font-medium text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-400"
          >
            Open Playground
            <ArrowRightIcon className="h-4 w-4" />
          </Link>
        </div>
      </div>
    </header>
  );
}
