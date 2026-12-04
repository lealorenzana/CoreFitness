import { useEffect, useState } from 'react';
import { WarningCircle } from '@phosphor-icons/react';
import Modal from '../ui/Modal';
import { listCancellationReasons, type CancellationReason } from '../../lib/api/cancellations';
import { memberCancelCoaching, requestCoachingCancel, peso, type Coaching } from '../../lib/api/coaching';
import { errorMessage } from '../../utils/errorMessage';

/**
 * Cancelling a coaching package (0308, owner 2026-12-04). Two cases, one dialog:
 * - **unpaid or free**: it cancels at once, with one of the gym's reasons (the same list sessions use);
 * - **paid**: the member asks, and the owner or desk reviews the refund. The package runs until they decide.
 * Every rule is enforced again in SQL; this dialog only asks the question well.
 */
export default function PackageCancelDialog({ open, coaching, onClose, onDone }: {
  open: boolean; coaching: Coaching | null; onClose: () => void; onDone: (asked: boolean) => void;
}) {
  const [reasons, setReasons] = useState<CancellationReason[]>([]);
  const [reason, setReason] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) { setWasOpen(open); setReason(''); setNote(''); setError(null); }

  useEffect(() => {
    if (!open) return;
    let gone = false;
    void (async () => {
      try { const rows = await listCancellationReasons('member'); if (!gone) setReasons(rows); }
      catch (e) { if (!gone) setError(errorMessage(e, 'Could not load the reasons.')); }
    })();
    return () => { gone = true; };
  }, [open]);

  const paid = !!coaching && (coaching.status === 'payment_sent' || (coaching.status === 'active' && (coaching.price ?? 0) > 0));
  const chosen = reasons.find((r) => r.key === reason) ?? null;
  const incomplete = !chosen || (chosen.needs_note && note.trim() === '');
  const first = coaching?.trainerName.split(' ')[0] ?? 'your coach';

  const submit = async () => {
    if (!coaching || incomplete) return;
    setBusy(true); setError(null);
    try {
      if (paid) await requestCoachingCancel(coaching.id, reason, note);
      else await memberCancelCoaching(coaching.id, reason, note);
      onDone(paid);
    } catch (e) {
      setError(errorMessage(e, 'That could not be sent.'));
    } finally { setBusy(false); }
  };

  return (
    <Modal isOpen={open} onClose={() => !busy && onClose()}
      title={paid ? 'Ask to cancel your package?' : coaching?.status === 'active' ? 'End your package?' : 'Cancel this package?'}
      subtitle={coaching ? `With ${coaching.trainerName}` : undefined}
      confirmLabel={busy ? 'Sending…' : paid ? 'Send to the gym' : 'Confirm cancellation'} cancelLabel="Keep it"
      confirmDisabled={busy || incomplete} onConfirm={submit}>
      <div className="flex flex-col" style={{ gap: 14 }} data-package-cancel={paid ? 'ask' : 'now'}>
        <p style={{ fontSize: 12.5, lineHeight: 1.55, color: 'var(--color-text-muted)' }}>
          {paid
            ? `You paid${coaching?.price ? ` ${peso(coaching.price)}` : ''} for this package, so the gym reviews your request and decides your refund. Your package keeps running with ${first} until they answer.`
            : `Nothing was paid, so it cancels right away. ${first} is told your reason.`}
        </p>
        <div>
          <p style={{ fontSize: 13.5, marginBottom: 10, color: 'var(--color-text-primary)' }}>Why are you cancelling?</p>
          <div className="flex flex-col" style={{ gap: 8 }}>
            {reasons.map((r) => {
              const on = r.key === reason;
              return (
                <button key={r.key} type="button" role="radio" aria-checked={on} disabled={busy} onClick={() => setReason(r.key)}
                  className="w-full text-left disabled:opacity-50"
                  style={{ minHeight: 50, padding: '0 16px', fontSize: 14.5, borderRadius: 'var(--radius-btn)',
                    background: on ? 'color-mix(in srgb, var(--color-primary) 16%, transparent)' : 'transparent',
                    color: on ? 'var(--color-primary-300)' : 'var(--color-text-primary)',
                    border: `1px solid ${on ? 'var(--color-primary)' : 'var(--color-hairline)'}` }}>
                  {r.label}
                </button>
              );
            })}
          </div>
        </div>
        {(chosen?.needs_note || paid) && (
          <div>
            <label htmlFor="pkg-cancel-note" className="block" style={{ fontSize: 13.5, marginBottom: 8, color: 'var(--color-text-primary)' }}>
              {chosen?.needs_note ? 'Tell us why' : 'Anything the gym should know (optional)'}
            </label>
            <textarea id="pkg-cancel-note" value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} disabled={busy}
              placeholder="A sentence is plenty" className="field-input w-full resize-none" style={{ fontSize: 14, padding: 12 }} />
          </div>
        )}
        {error && (
          <div className="flex items-start" style={{ gap: 8, fontSize: 12.5, lineHeight: 1.5, color: 'var(--color-secondary)' }}>
            <WarningCircle size={15} className="flex-shrink-0" style={{ marginTop: 1 }} /><span>{error}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
