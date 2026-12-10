import type { Metadata } from 'next';
import { Barlow, Geist } from 'next/font/google';
import type { ReactNode } from 'react';
import { ChartTooltip } from '@/components/ChartTooltip';
import { Nav } from '@/components/Nav';
import { SyncButton } from '@/components/SyncButton';
import { db, getKv } from '@/lib/db';
import { isConnected, signInEndsAt } from '@/lib/google';
import './globals.css';

export const metadata: Metadata = { title: 'Whoobit' };
// Bundled at build time, so pages make no request to Google.
const geist = Geist({ subsets: ['latin'], variable: '--geist' });
const barlow = Barlow({ subsets: ['latin'], weight: ['600', '700'], variable: '--barlow' });
export const dynamic = 'force-dynamic';

export default function RootLayout({ children }: { children: ReactNode }) {
  const d = db();
  return (
    <html lang="en" className={`${geist.variable} ${barlow.variable}`}>
      <body>
        <header><div className="bar"><div className="brand">WHOOBIT</div><Nav /><SyncButton connected={isConnected(d)} lastSync={getKv(d, 'last_sync_at')} endsAt={signInEndsAt(d)} /></div></header>
        <main>{children}</main>
        <ChartTooltip />
      </body>
    </html>
  );
}
