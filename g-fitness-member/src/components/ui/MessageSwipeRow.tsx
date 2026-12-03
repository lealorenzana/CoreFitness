import { useRef, type ReactNode } from 'react';
import { motion } from 'framer-motion';
import { DotsThree } from '@phosphor-icons/react';

export default function MessageSwipeRow({ name, revealed, onReveal, actions, children, busy }: {
  name: string; revealed: boolean; onReveal: (value: boolean) => void;
  actions: ReactNode; children: ReactNode; busy: boolean;
}) {
  const lastDrag = useRef(-Infinity);
  const front = useRef<HTMLDivElement>(null);
  return <li className="message-swipe-row" data-revealed={revealed} onKeyDown={event => {
    if (event.key === 'Escape' && revealed) { event.stopPropagation(); onReveal(false); front.current?.querySelector<HTMLButtonElement>('button')?.focus(); }
  }}>
    <div className="message-swipe-actions" inert={!revealed}>{actions}</div>
    <motion.div ref={front} className="message-swipe-front" style={{ touchAction: 'pan-y' }}
      drag={busy ? false : 'x'} dragConstraints={{ left: -148, right: 0 }} dragElastic={0} dragMomentum={false}
      animate={{ x: revealed ? -148 : 0 }} transition={{ duration: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : .22, ease: [.22,.72,.22,1] }}
      onDragStart={() => { lastDrag.current = performance.now(); }}
      onDragEnd={(_, info) => { lastDrag.current = performance.now(); onReveal(info.offset.x + (revealed ? -148 : 0) < -54); }}
      onClickCapture={event => { if (performance.now() - lastDrag.current < 250) { event.preventDefault(); event.stopPropagation(); } }}>
      {children}
      <button type="button" className="message-row-menu" disabled={busy} aria-label={`Actions for ${name}`} aria-expanded={revealed} onClick={() => onReveal(!revealed)}><DotsThree size={19} weight="bold" aria-hidden="true" /></button>
    </motion.div>
  </li>;
}
