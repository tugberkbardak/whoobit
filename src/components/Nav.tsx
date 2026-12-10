'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';

const LINKS = [['/', 'Today'], ['/plan', 'Plan'], ['/training', 'Training'], ['/runs', 'Runs'], ['/gym', 'Gym'], ['/recovery', 'Recovery'], ['/sleep', 'Sleep'], ['/settings', 'Settings']];

export function Nav() {
  const path = usePathname();
  const ref = useRef<HTMLElement>(null);
  // On phones the nav scrolls sideways: keep the current page in view.
  useEffect(() => { ref.current?.querySelector('[aria-current]')?.scrollIntoView({ inline: 'center', block: 'nearest' }); }, [path]);
  return <nav ref={ref} aria-label="Pages">{LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}</nav>;
}
