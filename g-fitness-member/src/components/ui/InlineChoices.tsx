import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, MagnifyingGlass } from '@phosphor-icons/react';
import './inline-picker.css';

/**
 * Choices that open on the page under their field, never in a floating sheet (owner, 2026-12-05: birthday,
 * province and city). The real <select> stays as the field: a tap opens this panel instead of any list, while the
 * keyboard, screen readers and the checks' selectOption still use the select itself. SelectEnhancer skips a select
 * marked `data-inline-select` (inlineTrigger.ts).
 */
export type Choice = { value: string; label: string; disabled?: boolean };

/** Bring a panel that opened below the fold into view, the way a list opening under a field should. */
function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => { ref.current?.scrollIntoView({ block: 'nearest' }); }, []);
  return ref;
}

/** Scroll the chosen item (or `startAt`) to the middle of its own box, without moving the page. */
function useCentre(box: React.RefObject<HTMLDivElement | null>, key: string | undefined) {
  useLayoutEffect(() => {
    const el = box.current;
    const on = key ? el?.querySelector<HTMLElement>(`[data-choice="${CSS.escape(key)}"]`) : null;
    if (el && on) el.scrollTo({ top: on.offsetTop - el.clientHeight / 2 + on.offsetHeight / 2 });
  }, [box, key]);
}

function Head({ title, onClose }: { title: string; onClose: () => void }) {
  return (
    <div className="ip-head">
      <span>{title}</span>
      <button type="button" onClick={onClose}>Close</button>
    </div>
  );
}

/** A grid of short choices: months, days, years. */
export function ChoiceGrid({ title, cols, items, value, onPick, onClose, scroll, startAt }: {
  title: string; cols: 3 | 4 | 7; items: Choice[]; value: string; onPick: (v: string) => void; onClose: () => void;
  scroll?: boolean; startAt?: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const panel = useReveal();
  useCentre(box, value || startAt);
  return (
    <div ref={panel} className="ip-panel" role="group" aria-label={title}>
      <Head title={title} onClose={onClose} />
      <div ref={box} className={`ip-grid${scroll ? ' ip-scroll' : ''}`} data-cols={cols} role="listbox" aria-label={title}>
        {items.map((c) => (
          <button key={c.value} type="button" role="option" aria-selected={c.value === value} disabled={c.disabled}
            data-choice={c.value} className="ip-cell" onClick={() => onPick(c.value)}>
            {c.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/** A long named list with search: provinces, towns. */
export function ChoiceList({ title, items, value, onPick, onClose }: {
  title: string; items: string[]; value: string; onPick: (v: string) => void; onClose: () => void;
}) {
  const [q, setQ] = useState('');
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return t ? items.filter((i) => i.toLowerCase().includes(t)) : items;
  }, [items, q]);
  const box = useRef<HTMLDivElement>(null);
  const panel = useReveal();
  useCentre(box, q ? undefined : value);
  return (
    <div ref={panel} className="ip-panel" role="group" aria-label={title}>
      <Head title={title} onClose={onClose} />
      {items.length > 10 && (
        <label className="ip-search">
          <MagnifyingGlass size={16} aria-hidden />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={`Search ${title.toLowerCase()}`} aria-label={`Search ${title.toLowerCase()}`} />
        </label>
      )}
      <div ref={box} className="ip-list ip-scroll" role="listbox" aria-label={title}>
        {shown.length === 0 && <p className="ip-none">Nothing matches “{q}”.</p>}
        {shown.map((i) => (
          <button key={i} type="button" role="option" aria-selected={i === value} data-choice={i} className="ip-row" onClick={() => onPick(i)}>
            <span className="truncate">{i}</span>
            {i === value && <Check size={16} weight="bold" aria-hidden />}
          </button>
        ))}
      </div>
    </div>
  );
}
