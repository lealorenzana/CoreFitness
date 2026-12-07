import { useEffect, useRef } from 'react';
import { ArrowRight, CaretDown } from '@phosphor-icons/react';
import { NocButton } from '../ui/noc';
import { CountRing } from './WorkoutParts';
import { glassCard } from './workoutFx';
import './workout-rest.css';

function clock(value: number) {
  const seconds = Math.max(0, Math.round(value));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const rest = String(seconds % 60).padStart(2, '0');
  return hours ? `${hours}:${String(minutes).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export default function WorkoutRest({
  left, total, upNext, onAdjust, onSkip, onHide,
}: {
  left: number;
  total: number;
  upNext: { title: string; detail: string };
  onAdjust: (deltaSeconds: number) => void;
  onSkip: () => void;
  onHide: () => void;
}) {
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    root.current?.querySelector<HTMLButtonElement>('button')?.focus();
    return () => { if (previous?.isConnected) previous.focus(); };
  }, []);
  const urgent = left <= 3.05;
  const pill = {
    height: 44, padding: '0 18px', borderRadius: 999, fontSize: 14, fontWeight: 600,
    background: 'var(--gw-pill, rgba(255, 255, 255, 0.06))', border: '1px solid rgb(var(--hair-rgb, 233 233 237) / 0.14)', color: 'var(--color-text-primary)',
  } as const;
  return (
    <div ref={root} role="dialog" aria-modal="true" aria-label="Rest" onKeyDown={event => {
      if (event.key === 'Escape') { event.preventDefault(); onHide(); }
      if (event.key !== 'Tab') return;
      const buttons = root.current?.querySelectorAll<HTMLButtonElement>('button:not(:disabled)');
      if (!buttons?.length) return;
      const first = buttons[0]; const last = buttons[buttons.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    }} className="workout-rest-view absolute inset-0 flex flex-col" style={{
      zIndex: 30, background: 'var(--gw-veil, rgba(8, 8, 14, 0.62))', backdropFilter: 'blur(22px) saturate(140%)', WebkitBackdropFilter: 'blur(22px) saturate(140%)',
    }}>
      <div className="flex items-center" style={{ padding: '10px var(--gutter) 0', gap: 10 }}>
        <button type="button" aria-label="Hide the rest timer" onClick={onHide} className="grid place-items-center noc-press" style={{ ...pill, width: 44, height: 44, padding: 0 }}><CaretDown size={18} weight="bold" /></button>
        <p className="flex-1 text-center" style={{ fontSize: 11.5, fontWeight: 600, letterSpacing: '0.14em', textTransform: 'uppercase', color: 'var(--color-text-muted)' }}>
          Rest
        </p>
        <span style={{ width: 44 }} />
      </div>
      <div className="flex-1 min-h-0 flex flex-col items-center justify-center noc-gw-zoom" style={{ gap: 22, padding: '0 var(--gutter)' }}>
        <CountRing size={248} stroke={12} fraction={total > 0 ? left / total : 0}>
          <div>
            <p className={`tabular-nums ${urgent ? 'noc-gw-urgent' : ''}`} style={{
              fontSize: 62, fontWeight: 800, lineHeight: 1, letterSpacing: '-0.03em',
              color: urgent ? 'var(--color-secondary)' : 'var(--color-text-primary)',
            }}>
              {clock(left)}
            </p>
            <p style={{ fontSize: 13, marginTop: 8, color: 'var(--color-text-muted)' }}>of {clock(total)}</p>
          </div>
        </CountRing>
        <div className="flex" style={{ gap: 10 }}>
          <button className="noc-press" style={pill} onClick={() => onAdjust(-15)}>−15 s</button>
          <button className="noc-press" style={pill} onClick={() => onAdjust(15)}>+15 s</button>
        </div>
        <div className="w-full" style={{ ...glassCard, padding: '14px 16px' }}>
          <p style={{ fontSize: 11.5, fontWeight: 700, letterSpacing: '0.12em', textTransform: 'uppercase', color: 'var(--color-secondary-300)' }}>Up next</p>
          <p className="truncate" style={{ fontSize: 17, fontWeight: 700, marginTop: 4, color: 'var(--color-text-primary)' }}>{upNext.title}</p>
          <p style={{ fontSize: 13, marginTop: 2, color: 'var(--color-text-secondary)' }}>{upNext.detail}</p>
        </div>
      </div>
      <div style={{ padding: '0 var(--gutter) max(14px, env(safe-area-inset-bottom))' }}>
        <NocButton variant="fill" className="w-full" style={{ height: 52 }} icon={<ArrowRight size={16} weight="bold" />} onClick={onSkip}>
          Skip rest
        </NocButton>
      </div>
    </div>
  );
}
