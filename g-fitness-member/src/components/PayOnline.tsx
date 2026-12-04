import { useState } from 'react';
import { CameraButton } from './ui/CameraCapture';
import { createPortal } from 'react-dom';
import { Camera, Copy, Check } from '@phosphor-icons/react';
import { Chip } from './ui/noc';
import { Field, TextInput } from './ui/Field';
import { shrinkImage } from '../lib/image';
import { toast } from './ui/Toast';
import { useT } from '../lib/i18n';
import type { GymPayMethod } from '../lib/api/renewalRequests';

export interface PayOnlineValue { methodId: string | null; reference: string; proof: string | null }

/**
 * Sending to the gym's own GCash / Maya / bank accounts (0167), or a coach's
 * when they are paid directly — the transfer row of PayChooser. One of the
 * accounts, the exact amount to send, then the reference and a screenshot for
 * the desk to check. Nothing here moves money — the member pays in their own
 * GCash or bank app, and the gym confirms it reached them.
 */
export default function PayOnline({ methods, amount, value, onChange, allowProof = true, qrHelp = false, receiptLabel, compact = false, reviewHint }: {
  methods: GymPayMethod[];
  amount: string;
  value: PayOnlineValue;
  onChange: (v: PayOnlineValue) => void;
  /** Receipt upload is enabled only when the caller can persist and review it. */
  allowProof?: boolean;
  qrHelp?: boolean;
  receiptLabel?: string;
  compact?: boolean;
  reviewHint?: string;
}) {
  const t = useT();
  const [copied, setCopied] = useState(false);
  const [big, setBig] = useState(false);
  const m = methods.find((x) => x.id === value.methodId) ?? methods[0];
  const qrSaveUrl = m.qr_image && /^(https?:\/\/|data:image\/(?:png|jpeg|webp);base64,)/i.test(m.qr_image) ? m.qr_image : null;
  const copy = async (text: string) => {
    try { await navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 1500); } catch { /* the number is on screen */ }
  };

  return (
    <div className="flex flex-col" style={{ gap: 14 }} data-pay-online data-compact-transfer={compact || undefined}>
      {methods.length > 1 && (
        <div className="flex flex-wrap" style={{ gap: 8 }}>
          {methods.map((x) => <Chip key={x.id} label={x.label} on={x.id === m.id} onClick={() => onChange({ ...value, methodId: x.id })} />)}
        </div>
      )}

      <div className="flex items-start" style={{ gap: 14 }} data-transfer-details>
        {m.qr_image && (
          <div className="flex flex-col items-center flex-none" data-transfer-qr>
            <button type="button" onClick={() => setBig(true)} aria-label={t('Show the QR code bigger')}
              style={{ flex: 'none', width: 112, borderRadius: 12, background: 'transparent', padding: 0, textAlign: 'center' }}>
              <img src={m.qr_image} alt={`${m.label} QR code`} style={{ width: 112, height: 112, objectFit: 'contain', background: '#fff', borderRadius: 12, padding: 6 }} />
              {/* Say it can be enlarged (2026-11-08): a small QR is hard to scan from another phone. */}
              <span style={{ display: 'block', marginTop: 4, fontSize: 11, fontWeight: 600, color: 'var(--color-primary-300)' }}>{t('Tap to enlarge')}</span>
            </button>
            {compact && qrHelp && qrSaveUrl && <a href={qrSaveUrl} download="payment-qr.png">Save QR code</a>}
          </div>
        )}
        <div className="min-w-0 flex-1" style={{ fontSize: 13, lineHeight: 1.5, color: 'var(--color-text-secondary)' }}>
          <p style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{t('Send exactly')}</p>
          <p style={{ fontSize: 22, fontWeight: 700, color: 'var(--color-secondary)' }}>{amount}</p>
          <p style={{ marginTop: 4, color: 'var(--color-text-primary)', fontWeight: 600 }}>{m.label}</p>
          {m.account_name && <p>{m.account_name}</p>}
          {m.account_number && (
            <button type="button" onClick={() => void copy(m.account_number as string)} className="inline-flex items-center noc-press"
              style={{ gap: 6, marginTop: 2, color: 'var(--color-primary-300)', fontWeight: 600 }}>
              {m.account_number} {copied ? <Check size={14} /> : <Copy size={14} />}
            </button>
          )}
          {compact && qrHelp && m.qr_image && <p className="coaching-transfer-scan-note">Scan with your wallet or bank app.</p>}
        </div>
      </div>
      {qrHelp && (!compact || !m.qr_image) && <p style={{ fontSize: 12, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>{m.qr_image ? 'Tap the QR code to enlarge it. Scan it using your wallet or bank app.' : 'No QR code was added for this account. You can use the account details above.'}</p>}
      {!compact && qrHelp && qrSaveUrl && <a href={qrSaveUrl} download="payment-qr.png" style={{ fontSize: 12, minHeight: 36, color: 'var(--color-primary-300)' }}>Save QR code</a>}
      {m.instructions && <p style={{ fontSize: 12.5, color: 'var(--color-text-muted)' }}>{m.instructions}</p>}

      <div className="flex flex-col" style={{ gap: compact ? 9 : 14 }} data-transfer-reference>
        {compact && <div className="coaching-transfer-review"><h3>Submit proof of payment</h3>{reviewHint && <p>{reviewHint}</p>}</div>}
        <Field label={t('Reference number from your receipt')}>
          <TextInput value={value.reference} maxLength={60} placeholder="e.g. 1009 876 543210" autoComplete="off"
            onChange={(e) => onChange({ ...value, methodId: m.id, reference: e.target.value })} />
        </Field>

        {allowProof && <div className="flex flex-col" style={{ gap: 14 }} data-transfer-proof>
          <label className="flex items-center noc-press" style={{ gap: 12, cursor: 'pointer' }}>
            {value.proof
              ? <img src={value.proof} alt="" style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover' }} />
              : <span className="grid place-items-center" style={{ width: 52, height: 52, borderRadius: 10, border: '1px dashed var(--color-hairline)' }}><Camera size={20} style={{ color: 'var(--color-text-muted)' }} /></span>}
            <span style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              {value.proof ? t('Screenshot added — tap to change') : t(receiptLabel ?? 'Add a screenshot of the receipt (helps the desk find it)')}
            </span>
            <input type="file" accept="image/*" className={compact ? 'sr-only' : 'hidden'} aria-label={t('Receipt screenshot')}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void shrinkImage(f, 1100, 'photo').then((url) => { if (url.length > 1500000) throw new Error('This image is too large. Choose a smaller receipt image.'); onChange({ ...value, methodId: m.id, proof: url }); }).catch(error => toast.error(error instanceof Error ? error.message : 'The receipt image could not be read'));
              }} />
          </label>
          <CameraButton title={t('Receipt screenshot')} label={t('Use camera')}
            onFile={(f) => void shrinkImage(f, 1100, 'photo').then((url) => { if (url.length > 1500000) throw new Error('This image is too large. Choose a smaller receipt image.'); onChange({ ...value, methodId: m.id, proof: url }); }).catch(error => toast.error(error instanceof Error ? error.message : 'The receipt image could not be read'))}
            className="inline-flex items-center gap-1.5 self-start" style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-secondary)' }} />
        </div>}
      </div>

      {big && m.qr_image && createPortal(
        <div role="dialog" aria-label={`${m.label} QR code`} onClick={() => setBig(false)}
          style={{ position: 'fixed', inset: 0, zIndex: 3000, background: 'rgba(0,0,0,0.85)', display: 'grid', placeItems: 'center', padding: 24 }}>
          <img src={m.qr_image} alt={`${m.label} QR code`} style={{ width: 'min(86vw, 360px)', background: '#fff', borderRadius: 16, padding: 12 }} />
        </div>, document.body)}
    </div>
  );
}
