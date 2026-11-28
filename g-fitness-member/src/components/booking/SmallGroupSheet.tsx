import { useCallback, useEffect, useState } from 'react';
import GlassSheet from '../ui/GlassSheet';
import { NocButton, Chip, StatusPill } from '../ui/noc';
import { Field, TextInput } from '../ui/Field';
import { toast } from '../ui/Toast';
import {
  addToGroup, groupCandidates, markGroupPaid, removeFromGroup, sessionGroup, setSessionGroup, PAY_WORDS, peso,
  type GroupRules, type SessionGroup,
} from '../../lib/api/smallGroups';

/**
 * One coaching session's small group (0296), for its coach: make it a group of 2 to the owner's most, at the
 * gym's usual price or its own; add people by name, mark who paid, remove someone. What each owes follows the
 * owner's rule and comes from the database. Size 1 makes it 1-on-1 again while nobody else is in it.
 */
export default function SmallGroupSheet({ sessionId, title, rules, onClose }: {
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
    try { await fn(); toast.success(said); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Could not do that'); }
    finally { setBusy(false); }
  };
  const isGroup = (group?.size ?? 1) > 1;
  const people = isGroup ? group?.people ?? [] : [];
  const sizes = Array.from({ length: rules.max }, (_, i) => i + 1);

  return (
    <GlassSheet open={!!sessionId} onClose={onClose} title="Small group" subtitle={title}>
      <div className="flex flex-col" style={{ gap: 14 }} data-small-group-sheet>
        <div>
          <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)', marginBottom: 6 }}>How many people</p>
          <div className="flex flex-wrap" style={{ gap: 6 }}>
            {sizes.map((n) => <Chip key={n} label={n === 1 ? '1-on-1' : `Up to ${n}`} on={size === n} onClick={() => setSize(n)} />)}
          </div>
        </div>
        {size > 1 && (
          <Field label="Price of the session" hint={PAY_WORDS[rules.pay]}>
            <TextInput inputMode="decimal" value={price} placeholder="No price" onChange={(e) => setPrice(e.target.value.replace(/[^0-9.]/g, ''))} aria-label="Price of the session" />
          </Field>
        )}
        {(size !== (group?.size ?? 1) || (size > 1 && String(group?.price ?? '') !== price)) && (
          <NocButton variant="action" disabled={busy}
            onClick={() => void run(() => setSessionGroup(sessionId!, size, size > 1 && price ? Number(price) : null),
              size > 1 ? `A group of up to ${size}` : 'Back to 1-on-1')}>Save</NocButton>
        )}

        {isGroup && (<>
          <div>
            <p style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)' }}>{people.length} of {group?.size} in it</p>
            {people.map((p) => (
              <div key={p.member_id} className="flex items-center" style={{ gap: 8, padding: '8px 0', borderBottom: '1px solid var(--color-separator)' }} data-group-person={p.name}>
                <span className="flex-1 min-w-0 truncate" style={{ fontSize: 14, color: 'var(--color-text-primary)' }}>{p.name}{p.host ? ' (booked it)' : ''}</span>
                <span style={{ fontSize: 12.5, color: 'var(--color-text-secondary)' }}>{peso(p.owed)}</span>
                {p.paid_at ? <StatusPill label="Paid" tone="structure" /> : null}
                <button type="button" disabled={busy} onClick={() => void run(() => markGroupPaid(sessionId!, p.member_id, !p.paid_at), p.paid_at ? 'Marked not paid' : 'Marked paid')}
                  style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-primary-300)' }} data-mark-paid>{p.paid_at ? 'Undo' : 'Mark paid'}</button>
                {!p.host && <button type="button" disabled={busy} onClick={() => void run(() => removeFromGroup(sessionId!, p.member_id), `${p.name} removed`)}
                  style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--color-secondary)' }}>Remove</button>}
              </div>
            ))}
          </div>
          {people.length < (group?.size ?? 0) && (
            <Field label="Add someone">
              <TextInput value={q} placeholder="Type a name" onChange={(e) => setQ(e.target.value)} aria-label="Add someone" />
            </Field>
          )}
          {(q.trim().length < 2 ? [] : hits).map((h) => (
            <button key={h.member_id} type="button" disabled={busy} className="text-left noc-press" data-group-hit
              onClick={() => void run(async () => { await addToGroup(sessionId!, h.member_id); setQ(''); }, `${h.name} added`)}
              style={{ fontSize: 14, padding: '6px 0', color: 'var(--color-text-primary)' }}>+ {h.name}</button>
          ))}
        </>)}
      </div>
    </GlassSheet>
  );
}
