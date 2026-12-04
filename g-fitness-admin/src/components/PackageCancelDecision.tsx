import { useState } from 'react';
import Modal from './ui/Modal';
import { showToast } from '../utils/toast';
import { decideCoachingCancel, deskEndCoaching, type CancelRequest, type CoachingRow } from '../lib/api/coaching';
import { daysBetween, todayKey } from '../utils/dates';

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;

/** The same pro-rata the database suggests (0308 coaching_refund_quote): unused days of an active term, else the full price. */
function quoteOf(c: CoachingRow): number {
  const price = Number(c.price ?? 0);
  if (price <= 0) return 0;
  if (c.status !== 'active' || !c.starts_on || !c.ends_on) return price;
  const from = todayKey() > c.starts_on ? todayKey() : c.starts_on;
  const left = Math.max(0, daysBetween(from, c.ends_on));
  return Math.round((price * left / Math.max(1, daysBetween(c.starts_on, c.ends_on))) * 100) / 100;
}

/**
 * Cancelling a paid package (0308, owner 2026-12-04): the owner or desk reviews a member's ask (approve with a
 * refund, or decline with a note the member reads), or ends a paid package itself with the same refund record.
 * The suggested refund is pro-rata for unused days, editable between ₱0 and the price; SQL checks it again.
 * Paid to the coach: the coach returns it and taps Returned.
 */
export default function PackageCancelDecision({ request, ending, names, onClose, onDone }: {
  /** A member's ask to decide. */
  request?: CancelRequest | null;
  /** Or a paid package the desk ends itself. */
  ending?: CoachingRow | null;
  names?: { member: string; coach: string };
  onClose: () => void;
  onDone: () => void;
}) {
  const open = !!request || !!ending;
  const price = request ? Number(request.price ?? 0) : Number(ending?.price ?? 0);
  const suggested = request ? Number(request.quote ?? price) : ending ? quoteOf(ending) : 0;
  const direct = (request?.feeMode ?? ending?.fee_mode) === 'trainer_direct';
  const member = request?.memberName ?? names?.member ?? 'The member';
  const coach = request?.trainerName ?? names?.coach ?? 'the coach';
  const key = request?.id ?? ending?.id ?? '';
  const [seen, setSeen] = useState(key);
  const [refund, setRefund] = useState(String(suggested));
  const [note, setNote] = useState('');
  const [declining, setDeclining] = useState(false);
  const [busy, setBusy] = useState(false);
  if (seen !== key) { setSeen(key); setRefund(String(suggested)); setNote(''); setDeclining(false); }

  const amount = Number(refund);
  const badAmount = refund.trim() === '' || !Number.isFinite(amount) || amount < 0 || amount > price;
  const submit = async () => {
    setBusy(true);
    try {
      if (request && declining) await decideCoachingCancel(request.id, false, null, note);
      else if (request) await decideCoachingCancel(request.id, true, amount, note);
      else if (ending) await deskEndCoaching(ending.id, amount, note);
      showToast(declining ? 'Declined. The member was told why.' : 'Package cancelled. The member and coach were told.', 'success');
      onDone();
    } catch (e) {
      showToast(e instanceof Error ? e.message : 'That could not be saved', 'error');
    } finally { setBusy(false); }
  };

  return (
    <Modal isOpen={open} onClose={() => !busy && onClose()} size="md"
      title={request ? (declining ? 'Decline the cancel request' : 'Approve the cancel request') : 'End a paid package'}
      subtitle={`${member} with ${coach}${price ? ` · paid ${peso(price)}` : ''}`}
      confirmLabel={busy ? 'Saving…' : declining ? 'Decline request' : 'Cancel package and record refund'}
      cancelLabel="Back" onConfirm={() => void submit()}
      confirmDisabled={busy || (declining ? note.trim() === '' : badAmount)}>
      <div className="space-y-4" data-package-cancel-decision>
        {request && (
          <div className="rounded-lg border px-3.5 py-3 text-sm" style={{ borderColor: 'var(--color-border)' }}>
            <p style={{ color: 'var(--color-text-primary)' }}><b>Reason:</b> {request.reason}</p>
            {request.note && <p className="mt-1" style={{ color: 'var(--color-text-secondary)' }}>{request.note}</p>}
            <p className="mt-1 text-xs" style={{ color: 'var(--color-text-secondary)' }}>
              Asked {new Date(request.createdAt).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' })}. The package keeps running until you decide.
            </p>
          </div>
        )}
        {request && (
          <div className="flex gap-2" role="radiogroup" aria-label="Your decision">
            {[false, true].map((d) => (
              <button key={String(d)} type="button" role="radio" aria-checked={declining === d} disabled={busy}
                onClick={() => setDeclining(d)} className="h-9 flex-1 rounded-lg border text-xs font-semibold"
                style={{ borderColor: declining === d ? 'var(--color-primary)' : 'var(--color-border)', color: declining === d ? 'var(--color-primary)' : 'var(--color-text-secondary)' }}>
                {d ? 'Decline' : 'Approve'}
              </button>
            ))}
          </div>
        )}
        {!declining && (
          <label className="block">
            <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>Refund to give back (₱)</span>
            <input inputMode="decimal" value={refund} disabled={busy} data-refund-amount
              onChange={(e) => setRefund(e.target.value.replace(/[^0-9.]/g, ''))}
              className="mt-1.5 w-40 rounded-lg border px-3 py-2 text-sm"
              style={{ borderColor: badAmount ? 'var(--color-warning, #d97706)' : 'var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)' }} />
            <span className="block text-xs mt-1" style={{ color: 'var(--color-text-secondary)' }}>
              Suggested {peso(suggested)}: the unused days of the term. Between ₱0 and {peso(price)}.
              {direct ? ` Paid to the coach, so ${coach.split(' ')[0]} returns it and taps Returned.` : ' The member collects it at the desk; it shows in the drawer as a refund.'}
            </span>
          </label>
        )}
        <label className="block">
          <span className="block text-sm font-medium" style={{ color: 'var(--color-text-primary)' }}>
            {declining ? 'Why (the member reads this)' : 'Note (optional, the member reads it)'}
          </span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} disabled={busy}
            className="mt-1.5 w-full resize-none rounded-lg border px-3 py-2 text-sm"
            style={{ borderColor: 'var(--color-border)', background: 'var(--color-bg)', color: 'var(--color-text-primary)' }} />
        </label>
      </div>
    </Modal>
  );
}
