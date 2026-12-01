import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { useT } from '../../lib/i18n';

type Pose = 0 | 1 | 2 | 3 | 4 | 5;
type Frame = [Pose, number];
const rise: Frame[] = [[0, 135], [1, 105], [2, 125], [3, 0]];
const duck: Frame[] = [[2, 65], [1, 70], [0, 85]];

export default function CheckInMascot({
  visible, onHide,
}: { visible: boolean; onHide: () => void }) {
  const t = useT();
  const [pose, setPose] = useState<Pose | null>(null);
  const current = useRef<Pose | null>(null);

  useEffect(() => {
    const sprite = new Image();
    sprite.src = '/images/check-in-mascot-sprite.webp';
  }, []);

  useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let timer: number | undefined;
    function show(frame: Pose | null) {
      current.current = frame;
      setPose(frame);
    }
    function play(frames: Frame[], done: () => void, index = 0) {
      const frame = frames[index];
      if (!frame) { done(); return; }
      const [pose, delay] = frame;
      show(pose);
      timer = window.setTimeout(() => play(frames, done, index + 1), delay);
    }
    function blink() {
      if (motion.matches) return;
      timer = window.setTimeout(() => play([[4, 120], [3, 0]], blink), 2900);
    }
    function update() {
      window.clearTimeout(timer);
      if (visible) {
        timer = window.setTimeout(() => {
          if (motion.matches) show(3);
          else if (current.current === 3 || current.current === 4) { show(3); blink(); }
          else play(rise, blink);
        }, motion.matches ? 0 : 360);
      } else {
        timer = window.setTimeout(() => {
          const frame = current.current;
          if (motion.matches || frame === null) { show(null); return; }
          const steps: Frame[] = frame > 2 ? [[5, 90], ...duck] : duck.slice(2 - frame);
          play(steps, () => show(null));
        }, 0);
      }
    }
    update();
    motion.addEventListener('change', update);
    return () => { window.clearTimeout(timer); motion.removeEventListener('change', update); };
  }, [visible]);

  if (pose === null) return null;
  const canHide = visible && pose >= 3 && pose !== 5;
  return (
    <button type="button" className="checkin-mascot" data-no-swipe data-mascot-pose={pose}
      tabIndex={canHide ? 0 : -1} aria-hidden={!canHide || undefined}
      aria-label={t('Hide peeking mascot')} onClick={canHide ? onHide : undefined}
      style={{
        '--sprite-column': `${pose % 3 * 50}%`,
        '--sprite-row': pose < 3 ? '0%' : '100%',
        pointerEvents: canHide ? 'auto' : 'none',
      } as CSSProperties}>
      <span className="checkin-mascot-frame" aria-hidden="true" />
    </button>
  );
}
