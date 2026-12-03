import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ArrowUp } from '@phosphor-icons/react';

/** Follows the member shell's scroll area and stays above its navigation. */
export default function BackToTop() {
  const anchor = useRef<HTMLSpanElement>(null);
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const main = anchor.current?.closest('main');
    if (!main) return;
    const update = () => setVisible(main.scrollTop > Math.min(200, main.clientHeight * .35) || main.scrollTop > 40 && main.scrollTop + main.clientHeight >= main.scrollHeight - 24);
    update();
    main.addEventListener('scroll', update, { passive: true });
    const observer = new ResizeObserver(update);
    observer.observe(main);
    if (main.firstElementChild) observer.observe(main.firstElementChild);
    return () => { main.removeEventListener('scroll', update); observer.disconnect(); };
  }, []);
  const root = document.getElementById('phone-overlay-root');
  return <><span ref={anchor} aria-hidden="true" className="learning-scroll-anchor" />{visible && root && createPortal(<button type="button" className="learning-back-to-top" aria-label="Back to top" onClick={() => {
    anchor.current?.closest('main')?.scrollTo({ top: 0, behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }}><ArrowUp size={20} weight="bold" /></button>, root)}</>;
}
