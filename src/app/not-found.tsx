import Link from 'next/link';
import { ArrowRightIcon, LogoMark } from '@/components/icons';

export default function NotFound() {
  return (
    <div className="bg-hero-glow flex min-h-screen flex-col items-center justify-center px-6 text-center">
      <LogoMark className="h-12 w-12" />
      <p className="mt-6 font-mono text-sm text-brand-300">404</p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">This page wandered off</h1>
      <p className="mt-3 max-w-md text-sm text-slate-400">
        The page you’re looking for doesn’t exist or was moved. Head back to the landing page or open the playground.
      </p>
      <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
        <Link
          href="/"
          className="inline-flex h-11 items-center gap-2 rounded-xl bg-brand-500 px-5 text-sm font-semibold text-white shadow-lg shadow-brand-500/25 transition hover:bg-brand-400"
        >
          Back to home
          <ArrowRightIcon className="h-4 w-4" />
        </Link>
        <Link
          href="/playground"
          className="inline-flex h-11 items-center rounded-xl border border-white/15 bg-white/5 px-5 text-sm font-medium text-white transition hover:bg-white/10"
        >
          Open playground
        </Link>
      </div>
    </div>
  );
}
