import { useEffect, useState } from 'react';
import Modal from './ui/Modal';
import { coachingReceiptsEnabled, getCoachingReceipt, type CoachingReceiptData } from '../lib/api/coachingReceipts';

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
  return <><button type="button" className="a-btn ghost sm" onClick={() => { void view(); }}>View receipt</button>
    <Modal isOpen={open} onClose={() => setOpen(false)} title="Coaching payment receipt" subtitle="Verify the receiving account before confirming payment" hideFooter>
      {error ? <p role="alert">{error}</p> : !receipt ? <p>Loading receipt…</p> : <><p style={{ marginBottom: 16 }}>Reference: <strong>{receipt.reference ?? 'Not provided'}</strong></p>{receipt.image ? <img src={receipt.image} alt="Submitted coaching payment receipt" style={{ width: '100%', maxHeight: '65vh', objectFit: 'contain', borderRadius: 12 }} /> : <p>No receipt image was attached.</p>}</>}
    </Modal></>;
}
