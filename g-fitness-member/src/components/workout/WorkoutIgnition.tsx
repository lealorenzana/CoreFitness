import type { ReactNode } from 'react';

/** Decorative electricity stays outside the action's hit target and readable label. */
export default function WorkoutIgnition({ active, children }: { active: boolean; children: ReactNode }) {
  return <span className={`workout-ignition${active ? ' is-charged' : ''}`}>
    {children}
    {active && <>
    <span className="ignition-buddy" aria-hidden="true"><svg viewBox="0 0 32 38" focusable="false">
      <path className="ignition-buddy-body" d="M18 3Q21 1 20 6L18 15H26Q30 15 27 19L13 35Q10 38 11 32L13 23H5Q1 23 4 19Z" />
      <g className="ignition-buddy-face"><path d="M13 17v1M20 17v1" /><path d="M14 21q2.5 3 5 0" /></g>
      <g className="ignition-buddy-blush"><path d="M10 20h1M22 20h1" /></g>
    </svg></span>
    <span className="ignition-pips" aria-hidden="true"><i /><i /><i /></span>
    <svg className="workout-electricity" viewBox="0 0 136 64" preserveAspectRatio="none" aria-hidden="true" focusable="false">
      <path className="electric-arc electric-arc-a" pathLength="100" d="M20 8H116Q128 8 128 20V44Q128 56 116 56H20Q8 56 8 44V20Q8 8 20 8Z" />
      <path className="electric-arc electric-arc-b" pathLength="100" d="M20 8H116Q128 8 128 20V44Q128 56 116 56H20Q8 56 8 44V20Q8 8 20 8Z" />
      <path className="electric-orbit-bolt" d="M1-5-3 1H0L-1 5 4-1H1Z" />
      <g className="electric-sparks electric-spark-a"><path d="M4 12Q4 16 8 16 4 16 4 20 4 16 0 16 4 16 4 12Z" /></g>
      <g className="electric-sparks electric-spark-b"><path d="M130 43Q130 47 134 47 130 47 130 51 130 47 126 47 130 47 130 43Z" /></g>
      <g className="electric-bubbles"><circle cx="13" cy="59" r="1.2" /><circle cx="124" cy="5" r="1.2" /></g>
    </svg></>}
  </span>;
}
