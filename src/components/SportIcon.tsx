// Line icons in the style of Lucide, drawn inline so no icon package is needed.
const PATHS: Record<string, string[]> = {
  run: ['M4 16v-2.38C4 11.5 2.97 10.5 3 8c.03-2.72 1.49-6 4.5-6C9.37 2 10 3.8 10 5.5c0 3.11-2 5.66-2 8.68V16a2 2 0 1 1-4 0Z', 'M20 20v-2.38c0-2.12 1.03-3.12 1-5.62-.03-2.72-1.49-6-4.5-6C14.63 6 14 7.8 14 9.5c0 3.11 2 5.66 2 8.68V20a2 2 0 1 0 4 0Z', 'M16 17h4', 'M4 13h4'],
  lift: ['M14.4 14.4 9.6 9.6', 'M18.657 21.485a2 2 0 1 1-2.829-2.828l-1.767 1.768a2 2 0 1 1-2.829-2.829l6.364-6.364a2 2 0 1 1 2.829 2.829l-1.768 1.767a2 2 0 1 1 2.828 2.829z', 'm21.5 21.5-1.4-1.4', 'M3.9 3.9 2.5 2.5', 'M6.404 12.768a2 2 0 1 1-2.829-2.829l1.768-1.767a2 2 0 1 1-2.828-2.829l2.828-2.828a2 2 0 1 1 2.829 2.828l1.767-1.768a2 2 0 1 1 2.829 2.829z'],
  walk: ['M12 3a1 1 0 1 0 0 2 1 1 0 1 0 0-2', 'm9 20 3-6 3 6', 'm6 8 6 2 6-2', 'M12 10v4'],
  bike: ['M2 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0', 'M15 17.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0', 'M14 5a1 1 0 1 0 2 0 1 1 0 1 0-2 0', 'M12 17.5V14l-3-3 4-3 2 3h2'],
  other: ['M22 12h-4l-3 9L9 3l-3 9H2'],
};

export function sportKind(type: string): keyof typeof PATHS {
  if (type === 'RUNNING' || type === 'TREADMILL') return 'run';
  if (type === 'STRENGTH_TRAINING' || type === 'WEIGHTS') return 'lift';
  if (type === 'WALKING' || type === 'HIKING') return 'walk';
  return type.includes('BIK') ? 'bike' : 'other';
}

export const sportName = (type: string) => type.charAt(0) + type.slice(1).toLowerCase().replaceAll('_', ' ');

export function SportIcon({ type }: { type: string }) {
  return <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{PATHS[sportKind(type)].map((d) => <path key={d} d={d} />)}</svg>;
}
