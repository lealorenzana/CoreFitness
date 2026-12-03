import { useState } from 'react';
import GlassSheet from '../ui/GlassSheet';
import { NocButton } from '../ui/noc';
import { Field, TextInput } from '../ui/Field';
import type { RoutineExercise } from '../../lib/api/routines';

export default function RoutineWeightAdjuster({ items, initialIndex, onClose, onApply }: {
  items: RoutineExercise[]; initialIndex: number | null; onClose: () => void;
  onApply: (indices: number[], amount: number) => void;
}) {
  const [amount, setAmount] = useState('2.5');
  const [selected, setSelected] = useState<number[]>(() => initialIndex == null
    ? items.flatMap((e, i) => !e.isTimed && (e.targetWeightKg ?? 0) > 0 ? [i] : []) : [initialIndex]);
  const delta = Number(amount);
  const valid = Number.isFinite(delta) && delta > 0 && selected.length > 0
    && selected.every(i => Number.isFinite((items[i].targetWeightKg ?? 0) + delta));
  return <GlassSheet open onClose={onClose} title="Add weight" subtitle="Update your routine targets, then save when you’re ready." className="routine-weight-sheet"
    footer={<NocButton variant="fill" className="w-full" disabled={!valid} onClick={() => { onApply(selected, delta); onClose(); }}>Apply to {selected.length} {selected.length === 1 ? 'exercise' : 'exercises'}</NocButton>}>
    <Field label="Increase by · kg"><TextInput inputMode="decimal" value={amount} onChange={e => setAmount(e.target.value)} /></Field>
    <div className="routine-weight-presets">{[1, 2.5, 5].map(n => <button type="button" key={n} aria-pressed={delta === n} onClick={() => setAmount(String(n))}>+{n} kg</button>)}</div>
    <div className="routine-weight-selection"><strong>Choose exercises</strong><button type="button" onClick={() => setSelected(items.flatMap((e, i) => !e.isTimed && (e.targetWeightKg ?? 0) > 0 ? [i] : []))}>Select weighted</button><button type="button" onClick={() => setSelected([])}>Clear</button></div>
    <p className="routine-weight-hint">Exercises with a weight are selected by default. Select an unweighted exercise to give it a starting weight. Timed targets stay unchanged.</p>
    <div className="routine-weight-options">{items.map((e, i) => <label key={i} data-timed={e.isTimed || undefined}>
      <input type="checkbox" checked={selected.includes(i)} disabled={e.isTimed} onChange={ev => setSelected(prev => ev.target.checked ? [...prev, i] : prev.filter(n => n !== i))} />
      <span><strong>{e.name}</strong><small>{e.isTimed ? 'Timed exercise · unchanged' : `${e.targetWeightKg == null ? 'No weight set' : `${e.targetWeightKg} kg`}${selected.includes(i) && valid ? ` → ${Math.round(((e.targetWeightKg ?? 0) + delta) * 1000) / 1000} kg` : ''}`}</small></span>
    </label>)}</div>
    <p className="routine-weight-hint">This changes planned targets only. Your past workouts are kept as logged.</p>
  </GlassSheet>;
}
