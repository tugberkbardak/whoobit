import Link from 'next/link';
import type { ReactNode } from 'react';
import { CopyButton, GoogleClientForm } from '@/components/SetupForm';
import { db, getProfile } from '@/lib/db';
import { hasClient, isConnected, REDIRECT_URI } from '@/lib/google';

export const dynamic = 'force-dynamic';

const CONSOLE = 'https://console.cloud.google.com';
const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={`${CONSOLE}${href}`} target="_blank" rel="noreferrer">{children} ↗</a>;

function Step({ n, title, done, children }: { n: number; title: string; done: boolean; children: ReactNode }) {
  return (
    <div className="card stack setup">
      <h2 className="caps"><span>{n}. {title}</span>{done && <span className="ok">Done</span>}</h2>
      {children}
    </div>
  );
}

export default function SetupPage() {
  const d = db();
  const client = hasClient();
  const connected = isConnected(d);
  return (
    <section>
      <div className="top"><div><span className="sub">About 10 minutes, once</span><h1>Set up</h1></div></div>
      <p className="note">Your watch sends its data to your Google account. To let this app read it, you make a free key in Google Cloud.
        The key is yours alone, and your data goes straight from Google to this computer.</p>

      <Step n={1} title="Make your key in Google Cloud" done={client}>
        <p className="note">Sign in with the Google account your watch syncs to. Each link opens Google Cloud in a new tab.
          Check that your project is selected at the top of every page there.</p>
        <ol>
          <li><Out href="/projectcreate">Create a project</Out>. Any name works, for example Whoobit.</li>
          <li><Out href="/apis/library/health.googleapis.com">Open the Google Health API</Out> and click <b>Enable</b>.</li>
          <li><Out href="/auth/overview">Open Google Auth Platform</Out> and click <b>Get started</b>. Give the app a name and pick your email.
            Choose <b>External</b> as the audience, enter your email as the contact, then agree and click <b>Create</b>.</li>
          <li><Out href="/auth/audience">Open Audience</Out>. Under <b>Test users</b>, click <b>Add users</b> and add your own email.</li>
          <li><Out href="/auth/clients/create">Create a client</Out>. Choose <b>Web application</b>. Under <b>Authorized redirect URIs</b>,
            click <b>Add URI</b> and paste this address, then click <b>Create</b>:
            <div className="copyline"><code>{REDIRECT_URI}</code><CopyButton text={REDIRECT_URI} /></div></li>
        </ol>
      </Step>

      <Step n={2} title="Paste your key here" done={client}>
        <p className="note">Google shows a Client ID and a Client secret right after you click Create. Copy both now: the secret is only shown once.
          If you lose it, open your client in Google Cloud and add a new secret.</p>
        <GoogleClientForm saved={client} />
      </Step>

      <Step n={3} title="Connect your account" done={connected}>
        <p className="note">Google will say it hasn&apos;t verified this app. That is expected, because it is your own app.
          Click <b>Continue</b>, tick every box and allow access. The first sync reads up to a year of data and can take a few minutes.</p>
        <div className="actions">{client ? <a className="primary" href="/api/auth/start">{connected ? 'Connect again' : 'Connect Google'}</a> : <span className="note">Save your key first.</span>}</div>
        <p className="note stack">While your Google app is in testing, Google signs you out every 7 days. When <b>Connect Google</b> appears at the top right, click it.</p>
      </Step>

      <Step n={4} title="Add your goal" done={getProfile(d).configured}>
        <p className="note"><Link href="/settings">Open Settings</Link> and enter your goal race, training week and max heart rate. Your plan is built from these.</p>
      </Step>
    </section>
  );
}
