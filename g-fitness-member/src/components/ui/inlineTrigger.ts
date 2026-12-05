import type { SyntheticEvent } from 'react';

/** Props for a <select> whose choices open on the page (InlineChoices): a tap toggles the panel, never a list. */
export function inlineTrigger(open: boolean, toggle: () => void) {
  const tap = (e: SyntheticEvent) => { e.preventDefault(); toggle(); };
  return { 'data-inline-select': '', 'aria-expanded': open, onMouseDown: tap, onTouchEnd: tap };
}
