import '../app-installed.css';

/**
 * Behave like an installed app, not a web page (2026-10-11).
 *
 * Holding a picture in the trainer's rail opened the browser's own menu —
 * "Open in new tab", "Download image" — which no Android app has. The page's
 * long-press menu is switched off everywhere except where it belongs: text a
 * person types into (copy and paste) and links marked `data-allow-menu`.
 * Images also stop being draggable; CSS (`index.css`) stops the iOS callout.
 * A screen that wants its own long-press (the rail's room settings) listens
 * for it itself — see `useLongPress`.
 */
export function feelLikeAnApp(): void {
  // TWA/installed Android only. A normal browser keeps its zoom controls.
  const modes = ['standalone', 'fullscreen', 'minimal-ui'].map(mode => window.matchMedia(`(display-mode: ${mode})`));
  const fromAndroidApp = document.referrer.startsWith('android-app://');
  const viewport = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  const browserViewport = viewport?.content;
  const updateInstalledMode = () => {
    const installed = fromAndroidApp || /android/i.test(navigator.userAgent) && modes.some(mode => mode.matches);
    document.documentElement.classList.toggle('cf-installed-android', installed);
    if (viewport && browserViewport) viewport.content = installed
      ? `${browserViewport}, maximum-scale=1, user-scalable=no`
      : browserViewport;
  };
  updateInstalledMode();
  modes.forEach(mode => mode.addEventListener('change', updateInstalledMode));

  // Some Android providers expose pinch gestures despite the viewport hint.
  // Cancel only multi-touch; single-finger scrolling and custom swipes stay native.
  const stopPinch = (event: TouchEvent) => {
    if (document.documentElement.classList.contains('cf-installed-android') && event.touches.length > 1) event.preventDefault();
  };
  document.addEventListener('touchstart', stopPinch, { passive: false });
  document.addEventListener('touchmove', stopPinch, { passive: false });

  document.addEventListener('contextmenu', (e) => {
    const t = e.target as HTMLElement | null;
    if (!t) return;
    if (t.closest('input, textarea, [contenteditable="true"], [data-allow-menu]')) return;
    e.preventDefault();
  });
  document.addEventListener('dragstart', (e) => {
    if ((e.target as HTMLElement | null)?.tagName === 'IMG') e.preventDefault();
  });
}
