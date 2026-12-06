import type { ReactNode } from 'react';
import { ChartBar } from '@phosphor-icons/react';
import './program-progress.css';

/**
 * A program's progress as the Settings notifications widget (owner 2026-12-06): the big count of finished workouts,
 * a tick per workout, and an optional strip at the foot for what comes next. Shared by the program page and the
 * Train program sheet, so both read the same.
 */
export default function ProgramProgressCard({ completed, total, weeks, strip }: {
  completed: number; total: number; weeks: number; strip?: ReactNode;
}) {
  return (
    <div className="prg-hero" data-program-progress>
      <span className="prg-hero-head"><ChartBar size={16} aria-hidden />Progress<span className="prg-pill">{weeks} {weeks === 1 ? 'week' : 'weeks'}</span></span>
      <span className="prg-hero-summary">
        <strong>{completed}<span> / {total}</span></strong>
        <span className="prg-hero-caption">
          <span>{total === 1 ? 'workout complete' : 'workouts complete'}</span>
          {/* A tick per workout while they fit; a long program gets one bar. Nothing at all without a real total. */}
          {total > 0 && (total <= 16
            ? <span className="prg-meter" aria-hidden>{Array.from({ length: total }, (_, i) => <i key={i} data-on={i < completed} />)}</span>
            : <span className="prg-meter prg-meter--bar" aria-hidden><i style={{ width: `${Math.min(100, (completed / total) * 100)}%` }} /></span>)}
        </span>
      </span>
      {strip && <div className="prg-hero-strip">{strip}</div>}
    </div>
  );
}
