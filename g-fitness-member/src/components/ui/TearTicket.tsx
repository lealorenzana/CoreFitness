/*
 * Adapted from kokonutUI's Tear Button (@dorianbaffier, https://kokonutui.com), MIT License, Copyright (c) 2025 kokonutUI.
 * Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
 * documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
 * rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
 * persons to whom the Software is furnished to do so, subject to the following conditions: The above copyright notice
 * and this permission notice shall be included in all copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED.
 *
 * Changes for Core Fitness (2026-12-04): the body is any content and fills its row (measured, not a fixed width), the
 * colours are the gym's (plain CSS, `tt-*` in coaches-warp.css), a tap tears it too (not only a drag or the keyboard),
 * and onConfirm runs once the stub has fallen, since it usually navigates away.
 */
import { type KeyboardEvent, type PointerEvent, type ReactNode, useCallback, useEffect, useRef, useState } from 'react';
import { cn } from '../../lib/utils';

const HEIGHT = 76;
const STUB_WIDTH = 76;
const TEAR_ANGLE = 34;          // how far (deg) the stub swings about the foot of the perforation before it gives
const HOLES = 7;                // the perforation gives hole by hole: stick, then slip
const HOLD = 0.55;
const HOLD_SHARE = 0.3;
const SWING_STIFFNESS = 900;
const SWING_DAMPING = 42;
const RETURN_STIFFNESS = 520;
const RETURN_DAMPING = 22;
const GRAVITY = 2600;
const FALL_DISTANCE = 220;
const STEP = 1 / 120;
const TAP_SLOP = 6;             // px: less movement than this between down and up is a tap
const FIBRES = [1.6, 0.4, 2.2, 0.9, 1.8, 0.2, 2.4, 1.1, 0.5, 2, 1.4, 0.3, 2.3, 0.8, 1.7, 0.1, 2.1, 1.2, 0.6, 1.9];
const NOTCH = 8;
const bodyMask = `radial-gradient(circle at 100% 0, #0000 ${NOTCH}px, #000 ${NOTCH + 0.5}px) top / 100% 51% no-repeat, radial-gradient(circle at 100% 100%, #0000 ${NOTCH}px, #000 ${NOTCH + 0.5}px) bottom / 100% 51% no-repeat`;
const stubMask = `radial-gradient(circle at 0 0, #0000 ${NOTCH}px, #000 ${NOTCH + 0.5}px) top / 100% 51% no-repeat, radial-gradient(circle at 0 100%, #0000 ${NOTCH}px, #000 ${NOTCH + 0.5}px) bottom / 100% 51% no-repeat`;

type Phase = 'idle' | 'tearing' | 'flying' | 'torn';
const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), max);
const haptic = (ms: number) => { if (typeof navigator !== 'undefined' && 'vibrate' in navigator) navigator.vibrate(ms); };

/** Raw pull (0..1) to how far the tear has run, holding at each hole. */
function stickSlip(pull: number) {
  const scaled = clamp(pull, 0, 1) * HOLES;
  const hole = Math.min(Math.floor(scaled), HOLES - 1);
  const f = scaled - hole;
  const given = f < HOLD ? (f / HOLD) * HOLD_SHARE : HOLD_SHARE + ((f - HOLD) / (1 - HOLD)) * (1 - HOLD_SHARE);
  return (hole + given) / HOLES;
}

/** One side of the tear as a clip-path: ragged down to `tip`, straight below. side 1 = body's right edge, -1 = stub's left. */
function tornEdge(tip: number, width: number, side: 1 | -1) {
  const edge = side === 1 ? width : 0;
  const far = side === 1 ? 0 : width;
  const points = [`${far}px 0px`];
  const rows = Math.ceil((tip / HEIGHT) * FIBRES.length);
  for (let k = 0; k <= rows; k++) {
    const y = Math.min((k / FIBRES.length) * HEIGHT, tip);
    points.push(`${(edge - side * FIBRES[k % FIBRES.length]).toFixed(1)}px ${y.toFixed(1)}px`);
  }
  points.push(`${edge}px ${tip.toFixed(1)}px`, `${edge}px ${HEIGHT}px`, `${far}px ${HEIGHT}px`);
  return `polygon(${points.join(',')})`;
}

export default function TearTicket({ children, stubLabel, ariaLabel, onConfirm, className }: {
  /** The ticket's body: anything, laid out by the caller. */
  children: ReactNode;
  stubLabel: string;
  /** What tearing does, for screen readers ("Book Spin 45 on Fri, Dec 11"). */
  ariaLabel: string;
  /** Runs once the stub has come away and fallen. */
  onConfirm?: () => void;
  className?: string;
}) {
  const [phase, setPhase] = useState<Phase>('idle');
  const rootRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const stubRef = useRef<HTMLButtonElement>(null);
  const bodyW = useRef(240);
  const confirmRef = useRef(onConfirm);
  useEffect(() => { confirmRef.current = onConfirm; }, [onConfirm]);

  const sim = useRef({ angle: 0, speed: 0, target: 0, held: false, grabAngle: 0, hole: 0, raf: 0, last: 0, carry: 0,
    x: 0, y: 0, vx: 0, vy: 0, spin: 0, px: 0, py: 0, pt: 0, pvx: 0, pvy: 0, downX: 0, downY: 0, moved: false,
    auto: false, flying: false, reduceMotion: false });

  // The body fills the row; the stub keeps its width.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => { bodyW.current = Math.max(120, el.clientWidth - STUB_WIDTH); };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const hinge = useCallback(() => {
    const r = rootRef.current?.getBoundingClientRect();
    return r ? { x: r.left + bodyW.current, y: r.top + HEIGHT } : { x: 0, y: 0 };
  }, []);

  const drawTear = useCallback(() => {
    const s = sim.current;
    const tip = clamp(s.angle / TEAR_ANGLE, 0, 1) * HEIGHT;
    if (bodyRef.current) bodyRef.current.style.clipPath = tip > 0.5 ? tornEdge(tip, bodyW.current, 1) : '';
    if (stubRef.current) {
      stubRef.current.style.clipPath = tip > 0.5 ? tornEdge(tip, STUB_WIDTH, -1) : '';
      stubRef.current.style.transform = `rotate(${s.angle.toFixed(2)}deg)`;
    }
  }, []);

  const drawFlight = useCallback(() => {
    const s = sim.current;
    const stub = stubRef.current;
    if (!stub) return;
    stub.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px) rotate(${s.angle.toFixed(1)}deg)`;
    stub.style.opacity = clamp(1 - (s.y - FALL_DISTANCE * 0.5) / (FALL_DISTANCE * 0.5), 0, 1).toFixed(3);
  }, []);

  const detach = useCallback(() => {
    const s = sim.current;
    s.held = false;
    haptic(14);
    const rad = (s.angle * Math.PI) / 180;
    const tangential = ((s.speed * Math.PI) / 180) * HEIGHT;
    s.x = 0; s.y = 0;
    s.vx = Math.cos(rad) * tangential + clamp(s.pvx, -900, 900) * 0.6 + 90;
    s.vy = Math.sin(rad) * tangential + clamp(s.pvy, -900, 900) * 0.6 - 120;
    s.spin = s.speed * 0.6 + 140;
    s.flying = true;
    if (stubRef.current) stubRef.current.style.transition = 'none';
    setPhase('flying');
  }, []);

  const stepSwing = useCallback(() => {
    const s = sim.current;
    const firm = s.held || s.auto;
    const force = (s.target - s.angle) * (firm ? SWING_STIFFNESS : RETURN_STIFFNESS) - s.speed * (firm ? SWING_DAMPING : RETURN_DAMPING);
    s.speed += force * STEP;
    s.angle += s.speed * STEP;
    const hole = Math.floor(clamp(s.angle / TEAR_ANGLE, 0, 1) * HOLES);
    if (hole > s.hole) haptic(3);
    s.hole = hole;
    return s.angle >= TEAR_ANGLE * 0.995;
  }, []);

  const stepFlight = useCallback(() => {
    const s = sim.current;
    s.vy += GRAVITY * STEP;
    s.x += s.vx * STEP;
    s.y += s.vy * STEP;
    s.angle += s.spin * STEP;
    return s.y > FALL_DISTANCE;
  }, []);

  const advance = useCallback((elapsed: number) => {
    const s = sim.current;
    s.carry += elapsed;
    let finished = false;
    while (s.carry >= STEP && !finished) {
      s.carry -= STEP;
      if (s.flying) finished = stepFlight();
      else if (s.auto) { s.target = Math.min(s.target + STEP * 60, TEAR_ANGLE * 1.05); finished = stepSwing(); }
      else finished = stepSwing() && s.held;
    }
    return finished;
  }, [stepFlight, stepSwing]);

  const tickRef = useRef<(now: number) => void>(() => {});
  const wake = useCallback(() => {
    const s = sim.current;
    if (!s.raf) s.raf = requestAnimationFrame((t) => tickRef.current(t));
  }, []);

  useEffect(() => {
    tickRef.current = (now: number) => {
      const s = sim.current;
      s.raf = 0;
      const elapsed = s.last ? Math.min((now - s.last) / 1000, 0.05) : STEP;
      s.last = now;
      const flying = s.flying;
      const finished = advance(elapsed);
      if (flying) {
        drawFlight();
        if (finished) { s.last = 0; setPhase('torn'); return; }
        wake();
        return;
      }
      drawTear();
      if (finished) { s.auto = false; detach(); wake(); return; }
      const resting = !(s.held || s.auto) && Math.abs(s.angle) < 0.02 && Math.abs(s.speed) < 0.05;
      if (!resting) { wake(); return; }
      s.angle = 0; s.speed = 0; s.last = 0;
      drawTear();
      setPhase('idle');
    };
  }, [advance, detach, drawFlight, drawTear, wake]);

  useEffect(() => {
    const s = sim.current;
    const q = window.matchMedia('(prefers-reduced-motion: reduce)');
    s.reduceMotion = q.matches;
    const onChange = () => { s.reduceMotion = q.matches; };
    q.addEventListener('change', onChange);
    return () => { q.removeEventListener('change', onChange); cancelAnimationFrame(s.raf); s.raf = 0; };
  }, []);

  // Reduced motion: the stub fades where it tore instead of falling.
  useEffect(() => {
    if (phase !== 'flying' || !sim.current.reduceMotion) return;
    const s = sim.current;
    cancelAnimationFrame(s.raf);
    s.raf = 0; s.last = 0;
    if (stubRef.current) { stubRef.current.style.transition = 'opacity 180ms ease-out'; stubRef.current.style.opacity = '0'; }
    const id = window.setTimeout(() => setPhase('torn'), 180);
    return () => window.clearTimeout(id);
  }, [phase]);

  // The stub has fallen: do the thing. A fresh stub is printed in case the page is still here (a back navigation).
  useEffect(() => {
    if (phase !== 'torn') return;
    confirmRef.current?.();
    const id = window.setTimeout(() => {
      const s = sim.current;
      Object.assign(s, { angle: 0, speed: 0, target: 0, hole: 0, flying: false });
      if (bodyRef.current) bodyRef.current.style.clipPath = '';
      setPhase('idle');
    }, 1600);
    return () => window.clearTimeout(id);
  }, [phase]);

  const tearByItself = () => {
    const s = sim.current;
    s.auto = true;
    s.target = 0;
    setPhase('tearing');
    wake();
  };

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    const s = sim.current;
    if (phase === 'flying' || phase === 'torn' || s.auto) return;
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    const h = hinge();
    s.grabAngle = (Math.atan2(e.clientY - h.y, e.clientX - h.x) * 180) / Math.PI - s.angle;
    s.held = true;
    s.px = s.downX = e.clientX;
    s.py = s.downY = e.clientY;
    s.pt = e.timeStamp;
    s.pvx = 0; s.pvy = 0;
    s.moved = false;
    setPhase('tearing');
    wake();
  };

  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    const s = sim.current;
    if (!s.held) return;
    if (Math.hypot(e.clientX - s.downX, e.clientY - s.downY) > TAP_SLOP) s.moved = true;
    const dt = e.timeStamp - s.pt;
    if (dt > 0) {
      s.pvx = s.pvx * 0.5 + ((e.clientX - s.px) / dt) * 500;
      s.pvy = s.pvy * 0.5 + ((e.clientY - s.py) / dt) * 500;
    }
    s.px = e.clientX; s.py = e.clientY; s.pt = e.timeStamp;
    const h = hinge();
    const raw = (Math.atan2(e.clientY - h.y, e.clientX - h.x) * 180) / Math.PI - s.grabAngle;
    const pull = raw < 0 ? raw * 0.15 : raw;   // pushing the stub back in only gives a little
    s.target = pull >= TEAR_ANGLE ? TEAR_ANGLE * 1.05 : stickSlip(Math.max(pull, 0) / TEAR_ANGLE) * TEAR_ANGLE + Math.min(pull, 0);
    wake();
  };

  const onPointerUp = () => {
    const s = sim.current;
    if (!s.held) return;
    s.held = false;
    if (!s.moved) { tearByItself(); return; }   // a tap tears it too
    s.target = 0;                                  // not torn through: it swings back and holds
    wake();
  };

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    e.preventDefault();
    if (phase !== 'idle' || e.repeat) return;
    tearByItself();
  };

  return (
    <div className={cn('tt', className)} ref={rootRef} style={{ height: HEIGHT }} data-phase={phase}>
      <div className="tt-body" ref={bodyRef} style={{ right: STUB_WIDTH, mask: bodyMask, WebkitMask: bodyMask }}>{children}</div>
      {phase !== 'torn' && (
        <button type="button" ref={stubRef} className="tt-stub" aria-label={ariaLabel}
          onKeyDown={onKeyDown} onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp}
          onPointerCancel={onPointerUp} onLostPointerCapture={onPointerUp}
          style={{ width: STUB_WIDTH, mask: stubMask, WebkitMask: stubMask, transformOrigin: '0 100%' }}>
          <span aria-hidden className="tt-perf" />
          <svg aria-hidden viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
            <path d="M6 6c6 0 12 3 12 11M14 14l4 4 4-4" />
          </svg>
          <span className="tt-label">{stubLabel}</span>
        </button>
      )}
    </div>
  );
}
