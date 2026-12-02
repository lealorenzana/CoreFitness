import type { ReactNode } from 'react';

/** Decorative electricity stays outside the action's hit target and readable label. */
export default function WorkoutIgnition({ active, children }: { active: boolean; children: ReactNode }) {
  return <span className={`workout-ignition${active ? ' is-charged' : ''}`}>
    {children}
    {active && <svg className="workout-electricity" viewBox="0 0 136 64" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="electric-arc electric-arc-a" d="M7 24L4 16 11 12 15 5 25 8 32 3 41 8 53 5 61 9 72 4 82 8 95 5 104 9 116 6 126 12 131 20 127 28" />
      <path className="electric-arc electric-arc-b" d="M129 35L133 43 126 48 123 57 112 54 103 61 94 55 82 60 72 56 61 61 50 56 37 60 29 54 17 57 10 51 4 43 9 34" />
      <path className="electric-leak electric-leak-a" d="M16 11L7 5 9 0M120 51l9 9 7-2M46 6l-3-6M90 58l3 6" />
      <path className="electric-leak electric-leak-b" d="M5 30L0 25M130 26l6-5M27 56l-7 8M107 7l5-7" />
      <g className="electric-sparks"><path d="M2 7h6M5 4v6M128 57h6M131 54v6M99 0v5M96 2h6" /></g>
    </svg>}
  </span>;
}
