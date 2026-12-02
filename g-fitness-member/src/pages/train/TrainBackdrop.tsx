import { lazy, Suspense, useEffect, useState } from 'react';

const Warp = lazy(() => import('@paper-design/shaders-react')
  .then(({ Warp }) => ({ default: Warp }))
  .catch(() => ({ default: () => null })));

const paletteTokens = ['--color-bg', '--color-primary-800', '--color-primary', '--color-primary-400'];

export default function TrainBackdrop() {
  const [colors, setColors] = useState<string[]>([]);
  const [reducedMotion, setReducedMotion] = useState(true);

  useEffect(() => {
    const root = document.documentElement;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let supportsWebGL: boolean | undefined;
    const updateMotion = () => setReducedMotion(motion.matches);
    const updateColors = () => {
      if (root.dataset.mode === 'light') {
        setColors((current) => current.length ? [] : current);
        return;
      }
      if (supportsWebGL === undefined) {
        const context = document.createElement('canvas').getContext('webgl2');
        supportsWebGL = Boolean(context);
        context?.getExtension('WEBGL_lose_context')?.loseContext();
      }
      if (!supportsWebGL) return;
      const style = getComputedStyle(root);
      const next = paletteTokens.map((token) => style.getPropertyValue(token).trim());
      setColors((current) => current.every((color, index) => color === next[index]) && current.length === next.length
        ? current
        : next);
    };
    const observer = new MutationObserver(updateColors);
    observer.observe(root, { attributes: true, attributeFilter: ['data-mode', 'style'] });
    motion.addEventListener('change', updateMotion);
    updateColors();
    updateMotion();
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', updateMotion);
    };
  }, []);

  return (
    <div className="train-backdrop" aria-hidden="true">
      {colors.length > 0 && (
        <Suspense fallback={null}>
          <Warp
            className="train-backdrop-shader"
            colors={colors}
            shape="edge"
            shapeScale={0.59}
            scale={1.45}
            rotation={120}
            proportion={0}
            softness={1}
            distortion={1}
            swirl={0.57}
            swirlIterations={7}
            frame={2400}
            speed={reducedMotion ? 0 : 0.24}
            maxPixelCount={800_000}
          />
        </Suspense>
      )}
    </div>
  );
}
