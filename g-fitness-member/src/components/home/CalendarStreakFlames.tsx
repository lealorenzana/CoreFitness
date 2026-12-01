import { useId, type CSSProperties } from 'react';

const outline = 'M2 104 C-3 83 2 63 21 55 C17 67 23 73 31 69 C44 62 31 49 41 34 C47 24 57 20 52 11 C50 7 54 5 59 8 C81 25 74 44 73 52 C74 60 84 60 88 53 C91 48 93 50 94 55 C102 73 102 91 98 104 Z';
const leaningLeft = 'M2 104 C-3 83 2 63 21 55 C17 67 23 73 31 69 C44 62 29 48 37 32 C40 21 49 17 44 8 C42 4 46 2 51 5 C73 22 74 44 73 52 C74 60 84 60 88 53 C91 48 93 50 94 55 C102 73 102 91 98 104 Z';
const leaningRight = 'M2 104 C-3 83 2 63 21 55 C17 67 23 73 31 69 C44 62 34 51 44 36 C54 27 64 23 59 14 C57 10 61 8 66 11 C88 28 74 44 73 52 C74 60 84 60 88 53 C91 48 93 50 94 55 C102 73 102 91 98 104 Z';

const clusters = [
  { x: -3, width: 67, height: 67, delay: -0.4, mirror: true },
  { x: 39, width: 41, height: 35, delay: -1.3, mirror: false },
  { x: 96, width: 30, height: 20, delay: -0.45, mirror: true },
  { x: 166, width: 37, height: 15, delay: -1.23, mirror: false },
  { x: 232, width: 43, height: 22, delay: -1.85, mirror: true },
  { x: 276, width: 49, height: 43, delay: -0.82, mirror: true },
  { x: 316, width: 76, height: 81, delay: -2.03, mirror: false },
];

/** Decorative only. The streak row's data attribute controls color and motion. */
export default function CalendarStreakFlames() {
  const id = useId();
  const shapes = {
    '--streak-flame-shape': `path("${outline}")`,
    '--streak-flame-left': `path("${leaningLeft}")`,
    '--streak-flame-right': `path("${leaningRight}")`,
  } as CSSProperties;

  return (
    <svg className="today-calendar-streak-glass" viewBox="0 0 360 116" preserveAspectRatio="none"
      aria-hidden="true" focusable="false" style={shapes}>
      <defs>
        <linearGradient id={`${id}-outer`} x1="0" y1="1" x2=".56" y2="0">
          <stop stopColor="var(--streak-flame-base)" stopOpacity=".30" />
          <stop offset=".31" stopColor="var(--streak-flame-base)" stopOpacity=".83" />
          <stop offset="1" stopColor="var(--streak-flame-highlight)" stopOpacity=".78" />
        </linearGradient>
        <linearGradient id={`${id}-inner`} x2="0" y2="1">
          <stop stopColor="var(--streak-flame-highlight)" stopOpacity=".68" />
          <stop offset="1" stopColor="var(--streak-flame-highlight)" stopOpacity=".25" />
        </linearGradient>
        <linearGradient id={`${id}-rim`} x2="0" y2="1">
          <stop stopColor="var(--streak-flame-base)" stopOpacity="0" />
          <stop offset="1" stopColor="var(--streak-flame-base)" stopOpacity=".37" />
        </linearGradient>
      </defs>
      <rect y="101" width="360" height="15" fill={`url(#${id}-rim)`} />
      {clusters.map(({ x, width, height, delay, mirror }) => (
        <g key={x} transform={`translate(${mirror ? x + width : x} ${117 - height}) scale(${(mirror ? -width : width) / 100} ${height / 100})`}>
          <g className="today-streak-flame-sway" style={{ animationDelay: `${delay}s`, '--streak-flame-delay': `${delay}s` } as CSSProperties}>
            <path className="today-streak-flame-shape" d={outline} fill={`url(#${id}-outer)`} />
            <g transform="translate(22 43) scale(.57 .60)">
              <path className="today-streak-flame-shape" d={outline} fill={`url(#${id}-inner)`} />
            </g>
          </g>
        </g>
      ))}
      {[20, 329, 349].map((x, i) => (
        <circle key={x} className="today-streak-ember" cx={x} cy="59" r="2"
          fill="var(--streak-flame-highlight)" style={{ animationDelay: `${-i * 0.83}s` }} />
      ))}
    </svg>
  );
}
