import { useEffect, useRef, useState, type ReactNode } from 'react';
import './widget-drawer.css';

/** The boxes at the top of Train's Classes tab as a pull-down drawer (owner, 2026-12-06): the handle under them
 *  drags them open or shut with the finger and snaps either way on release; a tap or Enter toggles. */
export default function WidgetDrawer({ open, onChange, children }: { open: boolean; onChange: (open: boolean) => void; children: ReactNode }) {
  const inner = useRef<HTMLDivElement>(null);
  const [full, setFull] = useState(0);
  const [drag, setDrag] = useState<number | null>(null);
  const start = useRef<{ y: number; moved: boolean } | null>(null);
  // No slide until the saved choice has had time to arrive, so a drawer saved shut does not close on every visit.
  const [ready, setReady] = useState(false);
  useEffect(() => { const t = window.setTimeout(() => setReady(true), 800); return () => window.clearTimeout(t); }, []);

  useEffect(() => {
    const el = inner.current; if (!el) return;
    const ro = new ResizeObserver(() => setFull(el.offsetHeight));
    ro.observe(el); return () => ro.disconnect();
  }, []);

  const base = open ? full : 0;
  const height = drag == null ? base : Math.min(full, Math.max(0, base + drag));
  const release = () => {
    const s = start.current; start.current = null;
    if (!s) return;
    if (!s.moved) { onChange(!open); return; }
    // Past a third of the way, it goes; short of that, it springs back.
    const next = open ? height > full * 0.66 : height > full * 0.33;
    setDrag(null);
    if (next !== open) onChange(next);
  };

  return <div className="widget-drawer" data-open={open || undefined} data-dragging={drag != null || undefined} data-ready={ready || undefined}>
    <div className="widget-drawer-body" id="classes-widgets" style={{ height }} inert={!open && drag == null ? true : undefined} aria-hidden={!open || undefined}>
      <div ref={inner} className="widget-drawer-inner">{children}</div>
    </div>
    <div className="widget-drawer-handle"
      onPointerDown={e => { start.current = { y: e.clientY, moved: false }; e.currentTarget.setPointerCapture(e.pointerId); }}
      onPointerMove={e => { const s = start.current; if (!s) return; const dy = e.clientY - s.y;
        if (!s.moved && Math.abs(dy) < 6) return; s.moved = true; setDrag(dy); }}
      onPointerUp={release}
      onPointerCancel={() => { start.current = null; setDrag(null); }}>
      {/* Pointer taps and drags are handled above; this click is the keyboard's (Enter or Space). */}
      <button type="button" aria-expanded={open} aria-controls="classes-widgets" aria-label={open ? 'Hide the widgets' : 'Show the widgets'}
        onClick={e => { if (e.detail === 0) onChange(!open); }}><span aria-hidden="true" /></button>
    </div>
  </div>;
}
