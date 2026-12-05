import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Printer, ReceiptText, X } from 'lucide-react';
import type { Receipt } from '../lib/platform';

const peso = (n: string | number) => '₱' + Number(n).toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: string) => new Date(d + 'T00:00:00+08:00').toLocaleDateString('en-PH', { day: 'numeric', month: 'long', year: 'numeric' });

/**
 * A gym's receipt (0138), in the receipt layout the member app uses (2026-12-04): icon and number at
 * the top, the lines, the total, how it was paid, then the note. Nothing to sign: it is the
 * platform's receipt to a gym. Number, amounts and our details are gym_payment_receipt()'s;
 * printing hides the app through `body.receipt-open`.
 */
export default function ReceiptSheet({ receipt: r, onClose }: { receipt: Receipt; onClose: () => void }) {
  useEffect(() => {
    document.body.classList.add('receipt-open');
    return () => document.body.classList.remove('receipt-open');
  }, []);
  const line = (label: string, value: string | null) => value && <li><span>{label}</span><span>{value}</span></li>;
  return createPortal((
    <div className="receipt-shade">
      <div className="receipt-bar">
        <span className="meta" style={{ flex: 1, marginTop: 0 }}>Print it, or save it as a PDF from the same dialog.</span>
        <button className="btn" onClick={() => window.print()}><Printer size={14} /> Print</button>
        <button className="btn ghost" onClick={onClose}><X size={14} /> Close</button>
      </div>
      <article className="receipt-paper rcp" role="document" aria-label={`Receipt ${r.receipt_no}`}>
        <header className="rcp-head">
          <span className="rcp-icon" aria-hidden><ReceiptText size={20} /></span>
          <span className="rcp-title">
            <strong>{r.business_name}</strong>
            <small>{[r.business_address, r.business_email, r.business_phone].filter(Boolean).join(' · ') || 'Official receipt'}</small>
          </span>
          <span className="rcp-no">#{r.receipt_no}</span>
        </header>
        <p className="rcp-date">{day(r.paid_on)}</p>

        <ul className="rcp-lines">
          {line('Plan', r.plan_name)}
          {line('Covers', r.covers_from ? `${day(r.covers_from)} to ${day(r.covers_until)}` : `to ${day(r.covers_until)}`)}
        </ul>
        <div className="rcp-total"><span>Amount received</span><strong>{peso(r.amount)}</strong></div>

        <ul className="rcp-lines rcp-info">
          {line('Received from', r.gym_name)}
          {line('Gym address', r.gym_address)}
          {line('Paid by', r.method)}
          {line('Reference', r.reference)}
        </ul>

        <footer className="rcp-foot">{r.receipt_note || 'Thank you for your payment! Keep this receipt for your records.'}</footer>
      </article>
    </div>
  ), document.body);
}
