'use client';
import { useEffect, useState } from 'react';

export type Step = { date: string; when: string; items: string[] };

// Ticks live in this browser only: a checklist is a personal scratchpad, not training data.
export function RaceChecklist({ raceDate, steps }: { raceDate: string; steps: Step[] }) {
  const key = `race-checklist-${raceDate}`;
  const [done, setDone] = useState<string[]>([]);
  useEffect(() => { setDone(JSON.parse(localStorage.getItem(key) ?? '[]')); }, [key]);
  const toggle = (item: string) => {
    const next = done.includes(item) ? done.filter((d) => d !== item) : [...done, item];
    setDone(next);
    localStorage.setItem(key, JSON.stringify(next));
  };
  return (
    <div className="checklist">
      {steps.map((s) => (
        <div key={s.when} className="checkgroup">
          <h3><span>{s.when}</span><small>{s.date}</small></h3>
          {s.items.map((item) => (
            <label key={item} className={done.includes(item) ? 'done' : ''}><input type="checkbox" checked={done.includes(item)} onChange={() => toggle(item)} />{item}</label>
          ))}
        </div>
      ))}
    </div>
  );
}
