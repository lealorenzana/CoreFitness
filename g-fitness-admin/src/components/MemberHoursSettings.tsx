import { useCallback, useEffect, useMemo, useState } from 'react';
import { Plus, Pencil, Trash2, Users } from 'lucide-react';
import Modal from './ui/Modal';
import { RdButton, RdField } from './ui/rd';
import { RD_INPUT, RD_INPUT_STYLE } from './ui/rdTokens';
import { SettingRow, useDoorExtras } from './DropInSettings';
import { deleteGroup, deleteWindow, memberHours, saveGroup, saveWindow, setGroupPeople, type HourWindow, type MemberGroup } from '../lib/api/doorExtras';
import { listPlans } from '../lib/api/membershipPlans';
import { supabase } from '../lib/supabaseClient';
import { showToast } from '../utils/toast';

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const WEEK = [1, 2, 3, 4, 5, 6, 0];
const MUTED = 'var(--color-text-muted)';
const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};
const dayWords = (d: number[]) => d.length === 7 ? 'Every day' : WEEK.filter((x) => d.includes(x)).map((x) => DAYS[x]).join(', ');
type Draft = { id?: string; label: string; days: number[]; starts: string; ends: string; who: HourWindow['who']; plan_ids: string[]; group_id: string; gender: 'female' | 'male' };
const EMPTY: Draft = { label: '', days: [1, 2, 3, 4, 5], starts: '06:00', ends: '08:00', who: 'gender', plan_ids: [], group_id: '', gender: 'female' };

/**
 * Members-only hours (0295), Settings → Members-only hours: what the door does, what members see, the windows
 * (days, from, to, for plans or a group or a gender on the profile) and the owner's groups. Renders nothing
 * before 0295. Only the owner changes windows and groups; the owner and the desk pick who is in a group.
 */
export default function MemberHoursSettings() {
  const { rules, chip } = useDoorExtras();
  const [windows, setWindows] = useState<HourWindow[]>([]);
  const [groups, setGroups] = useState<MemberGroup[]>([]);
  const [plans, setPlans] = useState<{ id: string; name: string }[]>([]);
  const [members, setMembers] = useState<{ id: string; name: string }[]>([]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [groupName, setGroupName] = useState('');
  const [peopleOf, setPeopleOf] = useState<MemberGroup | null>(null);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    // A reply without its lists is "none yet", never a crash of the whole Settings section.
    try { const r = await memberHours(); setWindows(Array.isArray(r?.windows) ? r.windows : []); setGroups(Array.isArray(r?.groups) ? r.groups : []); } catch { /* before 0295 the section is hidden */ }
  }, []);
  useEffect(() => {
    void (async () => {
      await load();
      const [p, { data: m }] = await Promise.all([listPlans().catch(() => []),
        supabase.from('gym_people').select('id, first_name, last_name').eq('role', 'member').eq('status', 'active').order('first_name')]);
      setPlans(p.filter((x) => x.is_active !== false).map((x) => ({ id: x.id, name: x.name })));
      setMembers((m ?? []).map((x) => ({ id: x.id, name: `${x.first_name ?? ''} ${x.last_name ?? ''}`.trim() || 'Member' })));
    })();
  }, [load]);
  const found = useMemo(() => members.filter((m) => m.name.toLowerCase().includes(q.trim().toLowerCase())), [members, q]);
  if (!rules) return null;

  const run = async (fn: () => Promise<unknown>, said: string) => {
    setBusy(true);
    try { await fn(); showToast(said, 'success'); await load(); return true; }
    catch (e) { showToast(e instanceof Error ? e.message : 'Could not save that', 'error'); return false; }
    finally { setBusy(false); }
  };
  const whoWords = (w: HourWindow) => w.who === 'gender' ? (w.gender === 'female' ? 'Women' : 'Men')
    : w.who === 'group' ? `Group: ${w.group_name ?? 'removed'}` : `Plans: ${plans.filter((p) => w.plan_ids.includes(p.id)).map((p) => p.name).join(', ') || 'removed'}`;
  const saveDraft = async () => {
    if (!draft) return;
    if (!draft.label.trim()) return showToast('Give the window a name members will see, like Ladies only.', 'error');
    if (draft.days.length === 0) return showToast('Pick at least one day.', 'error');
    if (draft.ends <= draft.starts) return showToast('The window has to end after it starts.', 'error');
    if (draft.who === 'plans' && draft.plan_ids.length === 0) return showToast('Pick at least one plan.', 'error');
    if (draft.who === 'group' && !draft.group_id) return showToast('Pick a group, or make one first.', 'error');
    const ok = await run(() => saveWindow({ id: draft.id, label: draft.label, days: draft.days, starts: draft.starts, ends: draft.ends,
      who: draft.who, plan_ids: draft.plan_ids, group_id: draft.group_id || null, gender: draft.gender, active: true }), 'Window saved.');
    if (ok) setDraft(null);
  };
  // These chips sit in the window's portal, outside the page's stylesheet, so they carry their own look.
  const chipStyle = (on: boolean) => ({ height: 34, padding: '0 14px', borderRadius: 999, fontSize: 13, fontWeight: 600,
    ...(on ? { background: 'color-mix(in srgb, var(--color-primary) 22%, transparent)', color: 'var(--color-text-primary)', border: '1px solid color-mix(in srgb, var(--color-primary) 70%, transparent)' }
      : { color: 'var(--color-text-secondary)', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.12)' }) });

  return (
    <div data-member-hours-settings>
      {/* Optional, and says so (owner, 2026-12-08): nothing changes at the door until a window is on. */}
      {(() => {
        const live = windows.filter((w) => w.active);
        const paused = windows.length - live.length;
        return (
          <div className="a-setting" style={{ marginBottom: 18 }} data-member-hours-state={live.length ? 'on' : 'off'}>
            <div className="t"><b>Members-only hours: {live.length ? 'On' : 'Off'}</b>
              <small>{live.length ? `${live.length} window${live.length === 1 ? '' : 's'} on${paused ? `, ${paused} paused` : ''}. Pause them all and everyone comes in whenever you are open.`
                : windows.length ? `Every window is paused, so everyone comes in whenever you are open.` : 'Optional. Everyone comes in whenever you are open until you add a window below.'}</small></div>
            {live.length > 0 && <button type="button" className="a-chip" disabled={busy} data-pause-all
              onClick={() => void run(async () => { for (const w of live) await saveWindow({ ...w, active: false }); }, 'All paused: everyone comes in whenever you are open.')}>Pause all</button>}
            {live.length === 0 && paused > 0 && <button type="button" className="a-chip" disabled={busy}
              onClick={() => void run(async () => { for (const w of windows) await saveWindow({ ...w, active: true }); }, 'All on again.')}>Turn all on</button>}
          </div>
        );
      })()}
      <SettingRow title="At the door" hint="someone comes in during a window that is not for them">
        {chip('member_hours_door', 'refuse', 'Refuse and say why', 'The door refuses and says why')}
        {chip('member_hours_door', 'firm', 'Always refuse', 'The door always refuses, the desk too')}
        {chip('member_hours_door', 'warn', 'Let in, warn the desk', 'People get in and the desk is told')}
      </SettingRow>
      {rules.member_hours_door === 'refuse' && (
        <SettingRow title="The front desk" hint="the kiosk never lets anyone in during a window that is not theirs">
          {chip('member_hours_desk_override', true, 'Can let them in anyway', 'The desk can let them in anyway')}
          {chip('member_hours_desk_override', false, 'Cannot', 'The desk cannot let them in')}
        </SettingRow>
      )}
      <SettingRow title="What members see" hint="on Today and This week">
        {chip('member_hours_show', 'mine', 'Only windows that keep them out', 'Members see only the windows that keep them out')}
        {chip('member_hours_show', 'all', 'Every window', 'Members see every window')}
      </SettingRow>

      <div className="flex items-center justify-between mt-5 mb-2">
        <b className="text-[14px]" style={{ color: 'var(--color-text-primary)' }}>Windows</b>
        <RdButton size="sm" variant="primary" icon={Plus} onClick={() => setDraft({ ...EMPTY })} data-add-window>Add a window</RdButton>
      </div>
      {windows.length === 0 ? <p className="a-sub" data-no-windows>No members-only hours. Everyone may come in whenever you are open.</p> : (
        <div className="flex flex-col gap-2" data-windows>
          {windows.map((w) => (
            <div key={w.id} className="a-setting" data-window={w.label}>
              <div className="t"><b>{w.label}{w.active ? '' : ' (paused)'}</b><small>{dayWords(w.days)}, {clock(w.starts)} to {clock(w.ends)} · {whoWords(w)}</small></div>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="a-chip" disabled={busy} onClick={() => void run(() => saveWindow({ ...w, active: !w.active }), w.active ? 'Paused.' : 'On again.')}>{w.active ? 'Pause' : 'Turn on'}</button>
                <button type="button" className="a-chip" aria-label={`Edit ${w.label}`} onClick={() => setDraft({ id: w.id, label: w.label, days: w.days, starts: w.starts.slice(0, 5), ends: w.ends.slice(0, 5),
                  who: w.who, plan_ids: w.plan_ids, group_id: w.group_id ?? '', gender: w.gender ?? 'female' })}><Pencil size={13} /></button>
                <button type="button" className="a-chip" aria-label={`Delete ${w.label}`} disabled={busy} onClick={() => void run(() => deleteWindow(w.id), 'Window deleted.')}><Trash2 size={13} /></button>
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between mt-5 mb-2">
        <b className="text-[14px]" style={{ color: 'var(--color-text-primary)' }}>Your groups</b>
      </div>
      <p className="a-sub mb-2">A group is a list of members you choose, for a window like Seniors hour or Team training. Deleting a group deletes its windows too.</p>
      <div className="flex flex-col gap-2" data-groups>
        {groups.map((g) => (
          <div key={g.id} className="a-setting" data-group={g.name}>
            <div className="t"><b>{g.name}</b><small>{g.member_ids.length} {g.member_ids.length === 1 ? 'member' : 'members'}</small></div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button type="button" className="a-chip" onClick={() => { setPeopleOf(g); setPicked(new Set(g.member_ids)); setQ(''); }}><Users size={13} /> Members</button>
              <button type="button" className="a-chip" aria-label={`Delete ${g.name}`} disabled={busy} onClick={() => void run(() => deleteGroup(g.id), 'Group deleted.')}><Trash2 size={13} /></button>
            </div>
          </div>
        ))}
        <div className="flex gap-2">
          <label className="flex-1"><input value={groupName} maxLength={60} placeholder="New group name" aria-label="New group name"
            onChange={(e) => setGroupName(e.target.value)} className={RD_INPUT} style={RD_INPUT_STYLE} /></label>
          <RdButton size="sm" variant="ghost" icon={Plus} disabled={busy || !groupName.trim()}
            onClick={() => void run(() => saveGroup(null, groupName), 'Group added.').then((ok) => { if (ok) setGroupName(''); })}>Add group</RdButton>
        </div>
      </div>

      <Modal isOpen={!!draft} onClose={() => setDraft(null)} title={draft?.id ? 'Edit a window' : 'Add a window'}
        subtitle="Only the members it is for get in during it." hideFooter>
        {draft && (
          <div className="flex flex-col gap-3" data-window-form>
            <RdField label="Name members see"><input value={draft.label} maxLength={60} placeholder="Ladies only" aria-label="Name members see"
              onChange={(e) => setDraft({ ...draft, label: e.target.value })} className={RD_INPUT} style={RD_INPUT_STYLE} /></RdField>
            <RdField label="Days"><div className="flex flex-wrap gap-1.5">
              {WEEK.map((d) => <button key={d} type="button" style={chipStyle(draft.days.includes(d))} aria-pressed={draft.days.includes(d)}
                onClick={() => setDraft({ ...draft, days: draft.days.includes(d) ? draft.days.filter((x) => x !== d) : [...draft.days, d] })}>{DAYS[d]}</button>)}
            </div></RdField>
            <div className="grid grid-cols-2 gap-3">
              <RdField label="From"><input type="time" value={draft.starts} aria-label="From" onChange={(e) => setDraft({ ...draft, starts: e.target.value })} className={RD_INPUT} style={RD_INPUT_STYLE} /></RdField>
              <RdField label="To"><input type="time" value={draft.ends} aria-label="To" onChange={(e) => setDraft({ ...draft, ends: e.target.value })} className={RD_INPUT} style={RD_INPUT_STYLE} /></RdField>
            </div>
            <RdField label="Who it is for"><div className="flex flex-wrap gap-1.5">
              {([['gender', 'A gender'], ['plans', 'Plans'], ['group', 'A group']] as const).map(([k, l]) =>
                <button key={k} type="button" style={chipStyle(draft.who === k)} aria-pressed={draft.who === k} data-who={k} onClick={() => setDraft({ ...draft, who: k })}>{l}</button>)}
            </div></RdField>
            {draft.who === 'gender' && (<>
              <div className="flex gap-1.5">
                {([['female', 'Women'], ['male', 'Men']] as const).map(([k, l]) =>
                  <button key={k} type="button" style={chipStyle(draft.gender === k)} aria-pressed={draft.gender === k} onClick={() => setDraft({ ...draft, gender: k })}>{l}</button>)}
              </div>
              <p className="text-[12.5px]" style={{ color: MUTED }}>Read from the gender on each member&rsquo;s profile. A member who left it blank is not let in during this window.</p>
            </>)}
            {draft.who === 'plans' && <div className="flex flex-wrap gap-1.5">
              {plans.map((p) => <button key={p.id} type="button" style={chipStyle(draft.plan_ids.includes(p.id))} aria-pressed={draft.plan_ids.includes(p.id)}
                onClick={() => setDraft({ ...draft, plan_ids: draft.plan_ids.includes(p.id) ? draft.plan_ids.filter((x) => x !== p.id) : [...draft.plan_ids, p.id] })}>{p.name}</button>)}
            </div>}
            {draft.who === 'group' && (groups.length === 0 ? <p className="text-[12.5px]" style={{ color: MUTED }}>Add a group below first.</p> : <div className="flex flex-wrap gap-1.5">
              {groups.map((g) => <button key={g.id} type="button" style={chipStyle(draft.group_id === g.id)} aria-pressed={draft.group_id === g.id}
                onClick={() => setDraft({ ...draft, group_id: g.id })}>{g.name}</button>)}
            </div>)}
            <div className="flex justify-end gap-2 mt-1">
              <RdButton variant="ghost" onClick={() => setDraft(null)}>Cancel</RdButton>
              <RdButton variant="primary" disabled={busy} onClick={() => void saveDraft()} data-save-window>Save window</RdButton>
            </div>
          </div>
        )}
      </Modal>

      <Modal isOpen={!!peopleOf} onClose={() => setPeopleOf(null)} title={peopleOf ? `Who is in ${peopleOf.name}` : ''} subtitle={`${picked.size} picked`} hideFooter>
        {peopleOf && (
          <div className="flex flex-col gap-2" data-group-people>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search members" aria-label="Search members" className={RD_INPUT} style={RD_INPUT_STYLE} />
            <div style={{ maxHeight: '48vh', overflowY: 'auto' }}>
              {found.map((m) => (
                <label key={m.id} className="flex items-center gap-2.5 px-2 py-2 cursor-pointer text-[13.5px]" style={{ color: 'var(--color-text-primary)' }}>
                  <input type="checkbox" className="accent-[var(--color-primary)]" checked={picked.has(m.id)}
                    onChange={() => setPicked((s) => { const n = new Set(s); if (n.has(m.id)) n.delete(m.id); else n.add(m.id); return n; })} />{m.name}
                </label>
              ))}
              {found.length === 0 && <p className="a-sub p-2">{members.length === 0 ? 'No active members yet.' : 'Nobody matches that.'}</p>}
            </div>
            <div className="flex justify-end gap-2">
              <RdButton variant="ghost" onClick={() => setPeopleOf(null)}>Cancel</RdButton>
              <RdButton variant="primary" disabled={busy} onClick={() => void run(() => setGroupPeople(peopleOf.id, [...picked]), 'Group saved.').then((ok) => { if (ok) setPeopleOf(null); })} data-save-people>Save</RdButton>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
