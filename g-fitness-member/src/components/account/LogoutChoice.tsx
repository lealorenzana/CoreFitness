import { useState } from 'react';
import Modal from '../ui/Modal';
import { NocButton } from '../ui/noc';
import { logout } from '../../utils/auth';

/**
 * The Log out question (owner, 2026-11-15): an everyday Log out button opens this and asks which, this device
 * (the main choice) or every device on the account. logout() stays the one sign-out path; `everywhere` only
 * changes its scope. Edge screens (suspended, gym paused, choose a gym, an invitation) stay one tap, this device.
 */
export default function LogoutChoice({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: () => void }) {
  const [busy, setBusy] = useState<'here' | 'all' | null>(null);
  const go = async (everywhere: boolean) => {
    setBusy(everywhere ? 'all' : 'here');
    try { await logout(everywhere); } finally { setBusy(null); }
    onDone();
  };
  const note = { fontSize: 12, lineHeight: 1.5, marginTop: -4, color: 'var(--color-text-muted)' };
  return (
    <Modal isOpen={open} onClose={() => !busy && onClose()} title="Log out" hideFooter
      subtitle="You will need your email and password to get back in.">
      <div className="flex flex-col" style={{ gap: 10 }} data-logout-choice>
        <NocButton variant="action" className="w-full" disabled={!!busy} onClick={() => void go(false)}>
          {busy === 'here' ? 'Logging out…' : 'Log out of this device'}
        </NocButton>
        <p style={note}>Only this phone or computer is signed out.</p>
        <span data-logout-everywhere>
          <NocButton variant="ghost" className="w-full" disabled={!!busy} onClick={() => void go(true)}>
            {busy === 'all' ? 'Logging out…' : 'Log out of all devices'}
          </NocButton>
        </span>
        <p style={note}>Every phone and computer on this account is signed out. Use this if a phone was lost.</p>
        <button type="button" disabled={!!busy} onClick={onClose}
          style={{ padding: '10px 0 2px', fontSize: 13.5, color: 'var(--color-text-secondary)' }}>
          Stay signed in
        </button>
      </div>
    </Modal>
  );
}
