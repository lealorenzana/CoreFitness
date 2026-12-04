import { useEffect, useState } from 'react';
import CenteredDialog from '../ui/CenteredDialog';
import { coachingReceiptsEnabled, getCoachingReceipt, type CoachingReceiptData } from '../../lib/api/coachingReceipts';

/** Read on demand. An uploaded image never confirms that money arrived. */
export default function CoachingReceipt({ id }: { id: string }) {
  const [enabled, setEnabled] = useState(false);
  const [open, setOpen] = useState(false);
  const [receipt, setReceipt] = useState<CoachingReceiptData>();
  const [error, setError] = useState('');
  useEffect(() => { let alive = true; void coachingReceiptsEnabled().then(value => { if (alive) setEnabled(value); }); return () => { alive = false; }; }, []);
  const view = async () => {
    setOpen(true); setReceipt(undefined); setError('');
    try { setReceipt(await getCoachingReceipt(id)); }
    catch (e) { setError(e instanceof Error ? e.message : 'The receipt could not be loaded.'); }
  };
  if (!enabled) return null;
  return <><button type="button" onClick={() => { void view(); }} style={{ minHeight: 40, fontSize: 12, color: 'var(--color-primary-300)' }}>View reference and receipt</button>
    <CenteredDialog open={open} onClose={() => setOpen(false)} title="Payment receipt" subtitle="Check the payment in the receiving account before confirming it">
      {error ? <p role="alert">{error}</p> : !receipt ? <p>Loading receipt…</p> : <>
        <p style={{ fontSize: 13, marginBottom: 16 }}>Reference: <strong>{receipt.reference ?? 'Not provided'}</strong></p>
        {receipt.image ? <img src={receipt.image} alt="Submitted coaching payment receipt" style={{ width: '100%', maxHeight: '65dvh', objectFit: 'contain', borderRadius: 12 }} /> : <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>No receipt image was attached.</p>}
      </>}
    </CenteredDialog></>;
}
