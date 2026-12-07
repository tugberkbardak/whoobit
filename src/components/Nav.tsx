'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

const LINKS = [['/', 'Today'], ['/plan', 'Plan'], ['/training', 'Training'], ['/runs', 'Runs'], ['/gym', 'Gym'], ['/recovery', 'Recovery'], ['/sleep', 'Sleep'], ['/settings', 'Settings']];

export function Nav() {
  const path = usePathname();
  return <nav aria-label="Pages">{LINKS.map(([href, label]) => <Link key={href} href={href} aria-current={path === href ? 'page' : undefined}>{label}</Link>)}</nav>;
}
