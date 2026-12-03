import { useRef, useState } from 'react';
import './coach-choice-pages.css';

export default function CoachChoicePages({ overview, details, label }: { overview: string; details: string; label: string }) {
  const rail = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(0);
  const move = (next: number) => rail.current?.scrollTo({ left: rail.current.clientWidth * next, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  return <div className="coach-choice-pages">
    <div ref={rail} className="coach-choice-page-rail" role="region" aria-label={`${label} information`} tabIndex={0}
      onKeyDown={event => { if (event.key === 'ArrowRight' || event.key === 'ArrowLeft') { event.preventDefault(); move(event.key === 'ArrowRight' ? 1 : 0); } }}
      onScroll={event => setPage(Math.round(event.currentTarget.scrollLeft / Math.max(1, event.currentTarget.clientWidth)))}>
      <div className="coach-choice-page"><p>{overview}</p><small>Swipe for details →</small></div>
      <div className="coach-choice-page"><strong>How it works</strong><p>{details}</p></div>
    </div>
    <div className="coach-choice-page-dots" aria-label={`${label} pages`}>{[0, 1].map(index => <button key={index} type="button" aria-label={`${label}: ${index === 0 ? 'overview' : 'how it works'}`} aria-pressed={page === index} onClick={() => move(index)}><span /></button>)}</div>
  </div>;
}
