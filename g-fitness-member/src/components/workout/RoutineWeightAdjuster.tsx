import { useState } from 'react';
import { Barbell, Check } from '@phosphor-icons/react';
import GlassSheet from '../ui/GlassSheet';
import { NocButton } from '../ui/noc';
import type { RoutineExercise } from '../../lib/api/routines';
import './program-progress.css';

/** Add weight to several exercises at once. The routine editor's solid sheet and widget look (owner 2026-12-06). */
export default function RoutineWeightAdjuster({ items, initialIndex, onClose, onApply }: {
  items: RoutineExercise[]; initialIndex: number | null; onClose: () => void;
  onApply: (indices: number[], amount: number) => void;
}) {
  const [amount, setAmount] = useState('2.5');
  const weighted = () => items.flatMap((e, i) => !e.isTimed && (e.targetWeightKg ?? 0) > 0 ? [i] : []);
  const [selected, setSelected] = useState<number[]>(() => initialIndex == null ? weighted() : [initialIndex]);
  const delta = Number(amount);
  const valid = Number.isFinite(delta) && delta > 0 && selected.length > 0
    && selected.every(i => Number.isFinite((items[i].targetWeightKg ?? 0) + delta));
  return <GlassSheet open onClose={onClose} title="Add weight" subtitle="Update your routine targets, then save when you’re ready." className="routine-weight-sheet re3-sheet"
    footer={<NocButton variant="fill" className="w-full" disabled={!valid} onClick={() => { onApply(selected, delta); onClose(); }}>Apply to {selected.length} {selected.length === 1 ? 'exercise' : 'exercises'}</NocButton>}>
    <section className="prg-hero rw3-hero" aria-label="Increase by">
      <span className="prg-hero-head"><Barbell size={16} aria-hidden />Increase by</span>
      <div className="rw3-amount">
        <button type="button" aria-label="Less weight" disabled={!(delta > 0.5)} onClick={() => setAmount(String(Math.max(0.5, Math.round((delta - 0.5) * 100) / 100)))}>−</button>
        <label>
          <input aria-label="Increase by, kg" inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value.replace(/[^\d.]/g, ''))} />
          <span aria-hidden>kg</span>
        </label>
        <button type="button" aria-label="More weight" onClick={() => setAmount(String(Math.round(((Number.isFinite(delta) ? delta : 0) + 0.5) * 100) / 100))}>+</button>
      </div>
      <div className="prg-hero-strip rw3-presets">
        {[1, 2.5, 5].map(n => <button type="button" key={n} aria-pressed={delta === n} onClick={() => setAmount(String(n))}>+{n} kg</button>)}
      </div>
    </section>
    <div className="rw3-head">
      <strong>Choose exercises</strong>
      <span>
        <button type="button" onClick={() => setSelected(weighted())}>Select weighted</button>
        <button type="button" onClick={() => setSelected([])}>Clear</button>
      </span>
    </div>
    <p className="rw3-note">Exercises with a weight are selected by default. Select an unweighted exercise to give it a starting weight. Timed targets stay unchanged.</p>
    <div className="rw3-list">{items.map((e, i) => {
      const on = selected.includes(i);
      return <label key={i} data-timed={e.isTimed || undefined} data-on={on || undefined}>
        <input type="checkbox" checked={on} disabled={e.isTimed} onChange={ev => setSelected(prev => ev.target.checked ? [...prev, i] : prev.filter(n => n !== i))} />
        <span className="rw3-text"><strong>{e.name}</strong><small>{e.isTimed ? 'Timed exercise · unchanged' : `${e.targetWeightKg == null ? 'No weight set' : `${e.targetWeightKg} kg`}${on && valid ? ` → ${Math.round(((e.targetWeightKg ?? 0) + delta) * 1000) / 1000} kg` : ''}`}</small></span>
        <span className="rw3-check" aria-hidden>{on && <Check size={13} weight="bold" />}</span>
      </label>;
    })}</div>
    <p className="rw3-note">This changes planned targets only. Your past workouts are kept as logged.</p>
  </GlassSheet>;
}
