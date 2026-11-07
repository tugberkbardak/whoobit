'use client';
import { useEffect, useRef } from 'react';

export function ChartTooltip() {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const hide = () => { el.hidden = true; };
    const show = (e: PointerEvent) => {
      const text = (e.target as Element | null)?.closest?.('[data-tip]')?.getAttribute('data-tip');
      if (!text) return hide();
      const [title, ...rest] = text.split('\n');
      const heading = document.createElement('b');
      heading.textContent = title;
      el.replaceChildren(heading, ...rest.map((line) => Object.assign(document.createElement('div'), { textContent: line })));
      el.hidden = false;
      const { width, height } = el.getBoundingClientRect();
      const above = e.clientY - height - 12;
      el.style.left = `${Math.max(8, Math.min(innerWidth - width - 8, e.clientX + 14))}px`;
      el.style.top = `${above < 8 ? e.clientY + 14 : above}px`;
    };
    document.addEventListener('pointermove', show);
    document.addEventListener('pointerdown', show);
    document.addEventListener('scroll', hide, true);
    return () => {
      document.removeEventListener('pointermove', show);
      document.removeEventListener('pointerdown', show);
      document.removeEventListener('scroll', hide, true);
    };
  }, []);
  // Hidden from screen readers because the page text and chart labels carry the key values.
  return <div className="charttip" ref={box} aria-hidden="true" hidden />;
}
