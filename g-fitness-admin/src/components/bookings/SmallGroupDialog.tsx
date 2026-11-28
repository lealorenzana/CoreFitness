import { useCallback, useEffect, useState } from 'react';
import Modal from '../ui/Modal';
import { RdButton, RdField } from '../ui/rd';
import { RD_INPUT, RD_INPUT_STYLE, TONE } from '../ui/rdTokens';

/** The chips here sit in a portal, outside the page's own stylesheet, so they carry their own look. */
const chip = (on: boolean) => ({ height: 34, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 600,
  ...(on ? { background: 'color-mix(in srgb, var(--color-primary) 22%, transparent)', color: 'var(--color-text-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 70%, transparent)' }
    : { color: 'var(--color-text-secondary)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.12)' }) });
import { showToast } from '../../utils/toast';
import {
  addToGroup, groupCandidates, markGroupPaid, removeFromGroup, sessionGroup, setSessionGroup, PAY_WORDS, peso,
  type GroupRules, type SessionGroup,
} from '../../lib/api/smallGroups';

/**
 * A coming coaching session's small group (0296), for the owner and the desk: size, price, who is in it, what
 * each owes under the gym's rule, who paid. The same rules as the coach's sheet; every write is the database's.
 */
export default function SmallGroupDialog({ sessionId, title, rules, onClose }: {
  sessionId: string | null; title: string; rules: GroupRules; onClose: () => void;
}) {
  const [group, setGroup] = useState<SessionGroup | null>(null);
  const [size, setSize] = useState(1);
  const [price, setPrice] = useState('');
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<{ member_id: string; name: string }[]>([]);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!sessionId) return;
    const g = await sessionGroup(sessionId).catch(() => null);
    setGroup(g);
    setSize(g?.size ?? 1);
    setPrice(g?.price != null ? String(g.price) : rules.price != null ? String(rules.price) : '');
  }, [sessionId, rules.price]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  useEffect(() => {
    if (!sessionId || q.trim().length < 2) return;
    let alive = true;
    const t = setTimeout(() => { void groupCandidates(sessionId, q).then((h) => { if (alive) setHits(h); }, () => undefined); }, 250);
    return () => { alive = false; clearTimeout(t); };
  }, [q, sessionId]);

  const run = async (fn: () => Promise<void>, said: string) => {
    setBusy(true);
    try { await fn(); showToast(said, 'success'); await load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not do that', 'error'); }
    finally { setBusy(false); }
  };
  const isGroup = (group?.size ?? 1) > 1;
  const people = isGroup ? group?.people ?? [] : [];
  const changed = size !== (group?.size ?? 1) || (size > 1 && String(group?.price ?? '') !== price);

  return (
    <Modal isOpen={!!sessionId} onClose={onClose} title="Small group" subtitle={title} hideFooter>
      <div className="flex flex-col gap-4" data-small-group-dialog>
        <RdField group label="How many people">
          <div className="flex flex-wrap gap-1.5">
            {Array.from({ length: rules.max }, (_, i) => i + 1).map((n) => (
              <button key={n} type="button" style={chip(size === n)} aria-pressed={size === n} onClick={() => setSize(n)} data-group-size={n}>
                {n === 1 ? '1-on-1' : `Up to ${n}`}</button>
            ))}
          </div>
        </RdField>
        {size > 1 && (
          <RdField label="Price of the session" hint={PAY_WORDS[rules.pay]}>
            <input inputMode="decimal" value={price} placeholder="No price" aria-label="Price of the session" className={RD_INPUT} style={RD_INPUT_STYLE}
              onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))} />
          </RdField>
        )}
        {changed && (
          <RdButton variant="primary" disabled={busy} data-save-group
            onClick={() => void run(() => setSessionGroup(sessionId!, size, size > 1 && price ? Number(price) : null), size > 1 ? `A group of up to ${size}` : 'Back to 1-on-1')}>Save</RdButton>
        )}
        {isGroup && (
          <div data-group-people>
            <p className="text-[13px] font-semibold" style={{ color: 'var(--color-text-primary)' }}>{people.length} of {group?.size} in it</p>
            {people.map((p) => (
              <div key={p.member_id} className="flex items-center gap-2 py-2" style={{ borderBottom: '1px solid var(--a-border, rgba(255,255,255,0.08))' }} data-group-person={p.name}>
                <span className="flex-1 min-w-0 truncate text-[13.5px]" style={{ color: 'var(--color-text-primary)' }}>{p.name}{p.host ? ' (booked it)' : ''}</span>
                <span className="text-[12.5px]" style={{ color: 'var(--color-text-secondary)' }}>{peso(p.owed)}</span>
                {p.paid_at && <span className="text-[12px] font-semibold rounded-md px-2 py-0.5" style={{ background: TONE.violet.bg, color: TONE.violet.fg }}>Paid</span>}
                <RdButton size="sm" variant="ghost" disabled={busy} data-mark-paid
                  onClick={() => void run(() => markGroupPaid(sessionId!, p.member_id, !p.paid_at), p.paid_at ? 'Marked not paid' : 'Marked paid')}>{p.paid_at ? 'Undo paid' : 'Mark paid'}</RdButton>
                {!p.host && <RdButton size="sm" variant="ghost" disabled={busy} onClick={() => void run(() => removeFromGroup(sessionId!, p.member_id), `${p.name} removed`)}>Remove</RdButton>}
              </div>
            ))}
            {people.length < (group?.size ?? 0) && (
              <div className="mt-3">
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Add someone: type a name" aria-label="Add someone" className={RD_INPUT} style={RD_INPUT_STYLE} />
                {(q.trim().length < 2 ? [] : hits).map((h) => (
                  <button key={h.member_id} type="button" disabled={busy} className="block w-full text-left text-[13.5px] py-1.5" style={{ color: 'var(--color-text-primary)' }} data-group-hit
                    onClick={() => void run(async () => { await addToGroup(sessionId!, h.member_id); setQ(''); }, `${h.name} added`)}>+ {h.name}</button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </Modal>
  );
}
