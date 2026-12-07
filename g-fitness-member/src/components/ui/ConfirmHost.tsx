import { useEffect, useState } from 'react';
import GlassSheet from './GlassSheet';
import { NocButton } from './noc';

/**
 * The app's own "are you sure" sheet. The browser's window.confirm shows the
 * page's address and, inside the APK or the in-app browser, may answer Cancel
 * by itself (owner, 2026-12-07), so nothing in the member app calls it.
 * Mounted once in App; `askConfirm()` resolves true only on the confirm button.
 */
type Ask = { title: string; body?: string; confirm: string; done: (ok: boolean) => void };
let show: ((a: Ask) => void) | null = null;

// eslint-disable-next-line react-refresh/only-export-components -- a helper shared with this component; only hot reload in development is affected
export function askConfirm(title: string, opts: { body?: string; confirm?: string } = {}): Promise<boolean> {
  return new Promise((done) => {
    if (!show) { done(false); return; }
    show({ title, body: opts.body, confirm: opts.confirm ?? 'Delete', done });
  });
}

export default function ConfirmHost() {
  const [ask, setAsk] = useState<Ask | null>(null);
  useEffect(() => { show = setAsk; return () => { show = null; }; }, []);
  const answer = (ok: boolean) => { ask?.done(ok); setAsk(null); };
  return (
    <GlassSheet open={!!ask} onClose={() => answer(false)} title={ask?.title ?? ''}
      footer={(
        <div className="grid" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10 }}>
          <NocButton variant="structure" onClick={() => answer(false)}>Cancel</NocButton>
          <NocButton onClick={() => answer(true)}>{ask?.confirm ?? 'Delete'}</NocButton>
        </div>
      )}>
      {ask?.body && <p style={{ fontSize: 14, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>{ask.body}</p>}
    </GlassSheet>
  );
}
