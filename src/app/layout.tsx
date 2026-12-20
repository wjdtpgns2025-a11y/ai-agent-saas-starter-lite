import type { Metadata } from 'next';
import { getAppName } from '@/lib/config';
import './globals.css';

export async function generateMetadata(): Promise<Metadata> {
  const appName = getAppName();
  return {
    title: {
      default: `${appName} — Free AI Agent Starter Kit (MIT)`,
      template: `%s · ${appName}`,
    },
    description:
      'A free, MIT-licensed Next.js 15 starter for streaming AI agents with tool calling, Demo Simulation Mode and a credit counter. Upgrade to Pro for metering, quotas, auth and Polar billing.',
  };
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-ink-950 font-sans text-slate-100 antialiased">{children}</body>
    </html>
  );
}
