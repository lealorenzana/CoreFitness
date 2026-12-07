import { useRef, useState } from 'react';
import { SignaturePad } from '@ark-ui/react/signature-pad';
import { CheckCircle, Receipt } from '@phosphor-icons/react';
import type { Signature } from '../../lib/api/paymentSignatures';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import './signed-receipt.css';

export interface ReceiptRow { label: string; value: string }

interface Props {
  gymName: string;
  /** The invoice number, or what to say while there is none yet. */
  number: string;
  date: string;
  items: ReceiptRow[];
  total: number;
  /** How it was paid: method, reference, status, billed to. */
  info: ReceiptRow[];
  signature: Signature | null;
  /** Given while unsigned: shows the pad. Left out, an unsigned receipt says so and nothing more. */
  onSign?: (s: Omit<Signature, 'signedAt'>) => Promise<void>;
}

// eslint-disable-next-line react-refresh/only-export-components -- a helper shared with this component; only hot reload in development is affected
export const receiptPeso = (n: number) => '₱' + n.toLocaleString('en-PH', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signedDay = (iso: string) => new Date(iso).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/** A signature redrawn from its strokes, in the screen's ink colour. */
export function SignatureInk({ s, className }: { s: Pick<Signature, 'width' | 'height' | 'paths'>; className?: string }) {
  return (
    <svg className={className} viewBox={`0 0 ${s.width} ${s.height}`} preserveAspectRatio="xMidYMid meet" role="img" aria-label="Customer signature">
      {s.paths.map((d, i) => <path key={i} d={d} fill="currentColor" />)}
    </svg>
  );
}

function Pad({ onSign }: { onSign: NonNullable<Props['onSign']> }) {
  const box = useRef<HTMLDivElement>(null);
  const [paths, setPaths] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const save = async () => {
    const r = box.current?.getBoundingClientRect();
    if (!r || paths.length === 0) return;
    setBusy(true);
    try { await onSign({ width: Math.round(r.width), height: Math.round(r.height), paths }); }
    catch (e) { toast.error(errorMessage(e, 'Your signature could not be saved')); }
    finally { setBusy(false); }
  };
  return (
    <SignaturePad.Root className="rc-pad" drawing={{ fill: 'currentColor', size: 3, simulatePressure: true }}
      onDrawEnd={(d) => setPaths(d.paths)}>
      <SignaturePad.Label className="rc-sign-label">Customer signature</SignaturePad.Label>
      <SignaturePad.Control ref={box} className="rc-pad-box">
        <SignaturePad.Segment className="rc-pad-ink" />
        <SignaturePad.ClearTrigger className="rc-pad-clear" onClick={() => setPaths([])}>Clear</SignaturePad.ClearTrigger>
        <SignaturePad.Guide className="rc-pad-guide" />
      </SignaturePad.Control>
      <div className="rc-pad-foot">
        <span>{paths.length ? 'Looks good? Sign to keep it.' : 'Please sign above'}</span>
        <button type="button" className="rc-pad-save" disabled={busy || paths.length === 0} onClick={() => void save()} data-receipt-sign>
          {busy ? 'Saving…' : 'Sign receipt'}
        </button>
      </div>
    </SignaturePad.Root>
  );
}

/** The receipt as the member sees it (owner, 2026-12-04): every line from the payment's own record, then their signature. */
export default function SignedReceipt({ gymName, number, date, items, total, info, signature, onSign }: Props) {
  return (
    <article className="rc" aria-label={`Receipt ${number}`}>
      <header className="rc-head">
        <span className="rc-icon" aria-hidden><Receipt size={20} weight="duotone" /></span>
        <span className="rc-title"><strong>{gymName}</strong><small>Official receipt</small></span>
        <span className="rc-no">{number === 'Pending' ? 'No. pending' : `#${number}`}</span>
      </header>
      <p className="rc-date">{date}</p>

      <ul className="rc-items">
        {items.map((r) => <li key={r.label}><span>{r.label}</span><span>{r.value}</span></li>)}
      </ul>
      <div className="rc-total"><span>Total</span><strong>{receiptPeso(total)}</strong></div>

      <dl className="rc-info">
        {info.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
      </dl>

      <section className="rc-sign">
        {signature ? (
          <>
            <span className="rc-sign-label">Customer signature</span>
            <div className="rc-signed-box"><SignatureInk s={signature} className="rc-signed-ink" /></div>
            <p className="rc-signed"><CheckCircle size={15} weight="fill" aria-hidden /> Signed {signedDay(signature.signedAt)}</p>
          </>
        ) : onSign ? <Pad onSign={onSign} /> : (
          <>
            <span className="rc-sign-label">Customer signature</span>
            <div className="rc-signed-box is-empty">Not signed yet</div>
          </>
        )}
      </section>

      <footer className="rc-foot">Thank you for your purchase! Keep this receipt for your records.</footer>
    </article>
  );
}
