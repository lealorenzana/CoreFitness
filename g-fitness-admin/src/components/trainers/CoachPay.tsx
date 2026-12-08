import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Banknote, CalendarCheck, Check, ChevronLeft, ChevronRight, HandCoins, Lock, Undo2 } from 'lucide-react';
import { showToast } from '../../utils/toast';
import { addDays, todayKey } from '../../utils/dates';
import { getGymContext } from '../../lib/gymContext';
import {
  behindOnDues, coachDues, coachDuesMonth, coachEarnings, coachEarningsMonth, coachPayFirstMonths, DUES_METHODS, getHouseRules, getSingleShare, recordDues, settleCut,
  settleSingle, singleSessionShares, undoDues, unsettleCut, unsettleSingle,
  type DuesMethod, type DuesMonth, type EarningsMonth, type HouseRules, type SingleShare, type SingleShareDay,
} from '../../lib/api/coachingRules';
import SkelRows from '../ui/SkelRows';
import FigBreakdown from '../ui/FigBreakdown';

const peso = (n: number) => `₱${n.toLocaleString('en-PH', { maximumFractionDigits: 2 })}`;
const dayLabel = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const monthLabel = (m: string) => new Date(`${m}T00:00:00`).toLocaleDateString('en-PH', { month: 'long', year: 'numeric' });

/** Every month from the first one the gym has (0316) to this month, newest first; before 0316, the months loaded. */
function monthsFrom(from: string | null | undefined, rows: { month: string }[] | null, now: string): string[] {
  const have = new Set((rows ?? []).map((x) => x.month));
  if (from) {
    const d = new Date(`${from.slice(0, 7)}-01T00:00:00`);
    for (let m = `${from.slice(0, 7)}-01`; m <= now; d.setMonth(d.getMonth() + 1), m = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-01`) have.add(m);
  }
  return [...have].sort().reverse();
}

/**
 * Trainers → Coach pay (0235): the gym's share of what members paid each coach
 * directly, and each coach's dues — the two money rules the owner set in
 * Setup → How coaching works / Settings → Personal training. The desk marks a month's share paid and records
 * dues; only the owner can undo either. A rule that is off says so and where to
 * switch it on, rather than showing an empty table.
 */
export default function CoachPay() {
  const navigate = useNavigate();
  const [rules, setRules] = useState<HouseRules | null | undefined>(undefined);
  const [earn, setEarn] = useState<EarningsMonth[] | null>(null);
  const [dues, setDues] = useState<DuesMonth[] | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  // 0321: the gym's share of single sessions, settled per coach per day (null before 0321).
  const [single, setSingle] = useState<SingleShare | null>(null);
  const [singleDays, setSingleDays] = useState<SingleShareDay[] | null>(null);
  const [isOwner, setIsOwner] = useState(false);
  const [earnMonth, setEarnMonth] = useState<string | null>(null);
  const [duesMonth, setDuesMonth] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  // 0316: the first month each table has, so the picker reaches every month, not just the ones loaded.
  const [first, setFirst] = useState<{ shareFrom: string | null; duesFrom: string | null } | null>(null);
  // The coach whose dues are being recorded, and the form's values.
  const [recording, setRecording] = useState<{ trainerId: string; amount: string; method: DuesMethod } | null>(null);
  const thisMonth = `${todayKey().slice(0, 7)}-01`;

  const load = useCallback(async () => {
    setFailed(null);
    const [r, ctx, s] = await Promise.all([getHouseRules(), getGymContext(), getSingleShare()]);
    setRules(r);
    setSingle(s);
    setIsOwner(ctx?.role === 'admin');
    if (!r) return;
    try {
      const today = todayKey();
      const [e, d, f, sd] = await Promise.all([r.cutOn ? coachEarnings(24) : Promise.resolve([]), r.duesOn ? coachDues(36) : Promise.resolve([]), coachPayFirstMonths(),
        s?.on ? singleSessionShares(addDays(today, -30), today) : Promise.resolve([])]);
      setEarn(e); setDues(d); setFirst(f); setSingleDays(sd);
    } catch (err) {
      setFailed(err instanceof Error ? err.message : 'Coach pay could not be loaded.');
    }
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const earnMonths = useMemo(() => monthsFrom(first?.shareFrom, earn, thisMonth), [earn, first, thisMonth]);
  const duesMonths = useMemo(() => monthsFrom(first?.duesFrom, dues, thisMonth), [dues, first, thisMonth]);
  // A month older than the loaded window: fetch just that month, once, kept apart so "behind" still counts
  // only the recent months it always did.
  const [oldEarn, setOldEarn] = useState<Record<string, EarningsMonth[]>>({});
  const [oldDues, setOldDues] = useState<Record<string, DuesMonth[]>>({});
  useEffect(() => {
    if (earnMonth && earn && !earn.some((x) => x.month === earnMonth) && !(earnMonth in oldEarn)) {
      void coachEarningsMonth(earnMonth).then((rows) => setOldEarn((c) => ({ ...c, [earnMonth]: rows }))).catch(() => setOldEarn((c) => ({ ...c, [earnMonth]: [] })));
    }
  }, [earnMonth, earn, oldEarn]);
  useEffect(() => {
    if (duesMonth && dues && !dues.some((x) => x.month === duesMonth) && !(duesMonth in oldDues)) {
      void coachDuesMonth(duesMonth).then((rows) => setOldDues((c) => ({ ...c, [duesMonth]: rows }))).catch(() => setOldDues((c) => ({ ...c, [duesMonth]: [] })));
    }
  }, [duesMonth, dues, oldDues]);
  const em = earnMonth ?? earnMonths[0] ?? null;
  const dm = duesMonth ?? duesMonths[0] ?? null;
  const behind = useMemo(() => new Map(behindOnDues(dues ?? [], thisMonth).map((b) => [b.trainerId, b.months])), [dues, thisMonth]);

  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); showToast(ok, 'success'); await load(); }
    catch (e) { showToast(e instanceof Error ? e.message : 'That did not go through', 'error'); }
    finally { setBusy(null); }
  };

  if (rules === undefined) return <div className="a-card"><SkelRows label="Loading coach pay…" /></div>;
  if (rules === null) {
    return <div className="a-card" data-coach-pay-missing><p className="a-sub">Coach pay is not available yet — the database update for it has not been added.</p></div>;
  }

  const off = (what: string, why: string, focus: string) => (
    <div className="flex flex-col items-start gap-2" style={{ padding: '6px 0' }} data-rule-off>
      <p className="a-sub inline-flex items-start gap-1.5"><Lock size={13} className="mt-0.5 flex-none" />{why}</p>
      <button type="button" className="a-btn sm" onClick={() => navigate(`/settings?tab=coaching&focus=${focus}`)}>Switch on {what} in Settings → Personal training</button>
    </div>
  );
  // One picker however many months there are (owner, 2026-12-07): older ‹ the month › newer, or pick from the list.
  const months = (list: string[], value: string | null, set: (m: string) => void, name: string) => {
    if (list.length === 0 || !value) return null;
    const i = list.indexOf(value);
    return (
      <div className="flex items-center gap-1.5" data-month-picker aria-label={name}>
        <button type="button" className="a-btn sm" aria-label="Older month" disabled={i >= list.length - 1} onClick={() => set(list[i + 1])}><ChevronLeft size={14} /></button>
        <select className="a-in" style={{ height: 32, width: 190, padding: '0 30px 0 10px', lineHeight: '30px', appearance: 'none', WebkitAppearance: 'none' }} value={value} onChange={(e) => set(e.target.value)} aria-label={name}>
          {list.map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}
        </select>
        <button type="button" className="a-btn sm" aria-label="Newer month" disabled={i <= 0} onClick={() => set(list[i - 1])}><ChevronRight size={14} /></button>
        {i > 0 && <button type="button" className="a-btn ghost sm" onClick={() => set(list[0])}>This month</button>}
      </div>
    );
  };

  const earnRows = [...(earn ?? []), ...(em ? oldEarn[em] ?? [] : [])].filter((x) => x.month === em);
  const duesRows = [...(dues ?? []), ...(dm ? oldDues[dm] ?? [] : [])].filter((x) => x.month === dm);

  // The Schedule's layout (owner, 2026-11-28): this month's figures in a column on the left, the two tables stacked.
  const shareTotal = earnRows.reduce((a, r) => a + r.owed, 0);
  const shareSettled = earnRows.filter((r) => r.settled).length;
  const coachTotal = earnRows.reduce((a, r) => a + r.paidTotal, 0);
  const pkgTotal = earnRows.reduce((a, r) => a + r.packages, 0);
  const duesDue = duesRows.reduce((a, r) => a + r.due, 0);
  const duesPaid = duesRows.reduce((a, r) => a + (r.paid ?? 0), 0);
  const behindNames = duesRows.filter((r) => (behind.get(r.trainerId) ?? 0) > 0).map((r) => r.trainerName.split(' ')[0]);
  return (
    <div className="pay-split" data-coach-pay>
      <div className="a-figstrip mb-figs" data-pay-figures>
        <div className="a-card">
          <div className="a-lbl">Gym&rsquo;s share{em ? `, ${monthLabel(em)}` : ''}</div>
          <div className="a-num">{rules.cutOn ? peso(shareTotal) : 'Off'}</div>
          <div className="a-sub" style={{ marginTop: 4 }}>{rules.cutOn ? `${shareSettled} of ${earnRows.length} coach${earnRows.length === 1 ? '' : 'es'} settled` : 'coaches keep all they are paid'}</div>
        </div>
        <div className="a-card">
          <div className="a-lbl">Paid to coaches</div>
          <div className="a-num">{peso(coachTotal)}</div>
          <div className="a-sub" style={{ marginTop: 4 }}>{pkgTotal} package{pkgTotal === 1 ? '' : 's'} marked received</div>
        </div>
        <div className="a-card">
          <div className="a-lbl">Dues collected{dm ? `, ${monthLabel(dm)}` : ''}</div>
          <div className="a-num">{rules.duesOn ? peso(duesPaid) : 'Off'}</div>
          {rules.duesOn && <div className="a-sub" style={{ marginTop: 4 }}>of {peso(duesDue)} due · {duesRows.filter((r) => r.paid != null).length} of {duesRows.length} paid</div>}
          {rules.duesOn && duesDue > 0 && <div className="a-bar" style={{ marginTop: 8 }}><i style={{ width: `${Math.min(100, (duesPaid / duesDue) * 100)}%` }} /></div>}
        </div>
        <div className="a-card" style={behindNames.length ? { borderColor: 'var(--a-warn-line, #3e310f)' } : undefined}>
          <div className="a-lbl" style={behindNames.length ? { color: 'var(--a-a300)' } : undefined}>Coaches behind on dues</div>
          <div className="a-num">{rules.duesOn ? behindNames.length : '—'}</div>
          <div className="a-sub" style={{ marginTop: 4 }}>{!rules.duesOn ? 'dues are off' : behindNames.length ? behindNames.slice(0, 3).join(' · ') + (behindNames.length > 3 ? ` · +${behindNames.length - 3}` : '') : 'everyone is up to date'}</div>
        </div>
        {rules.duesOn && (
          <FigBreakdown title="Dues paid, month by month" empty="No dues months yet."
            onPick={(m) => setDuesMonth(m)}
            rows={duesMonths.slice(0, 6).map((m) => {
              const inM = (dues ?? []).filter((x) => x.month === m);
              return { key: m, label: monthLabel(m), value: inM.filter((x) => x.paid != null).length, sub: `of ${inM.length} coach${inM.length === 1 ? '' : 'es'} · ${peso(inM.reduce((a, x) => a + (x.paid ?? 0), 0))}` };
            })} />
        )}
      </div>
      <div className="pay-main">
      {failed && <div className="a-card" role="alert"><p className="a-sub">{failed}</p></div>}

      <section className="a-card" data-coach-share>
        <div className="a-ct">
          <h3><HandCoins size={15} />The gym&rsquo;s share</h3>
          {rules.cutOn && <small>{rules.cutPercent}% of what members paid each coach</small>}
        </div>
        {!rules.cutOn ? off('the share', 'Off. Your coaches keep all of what members pay them.', 'share') : (
          <>
            {months(earnMonths, em, setEarnMonth, 'Share month')}
            <table className="a-table" style={{ marginTop: 10 }}>
              <thead><tr><th>Coach</th><th>Packages</th><th>Paid to coach</th><th>Gym&rsquo;s share</th><th /></tr></thead>
              <tbody>
                {earnRows.map((r) => (
                  <tr key={r.trainerId} data-share-row={r.trainerId}>
                    <td>{r.trainerName}</td>
                    <td>{r.packages}</td>
                    <td>{peso(r.paidTotal)}</td>
                    <td><b>{peso(r.owed)}</b>{r.settled && r.percent !== rules.cutPercent && <span className="a-sub"> at {r.percent}%</span>}</td>
                    <td style={{ textAlign: 'right' }}>
                      {r.settled ? (
                        <span className="inline-flex items-center gap-2">
                          <span className="a-pill v"><Check size={11} />Paid to the gym</span>
                          {isOwner && <button type="button" className="a-btn sm" disabled={busy === `u${r.trainerId}`} aria-label={`Undo ${r.trainerName}'s share for ${monthLabel(r.month)}`}
                            onClick={() => void act(`u${r.trainerId}`, () => unsettleCut(r.trainerId, r.month), 'Marked not paid')}><Undo2 size={13} /></button>}
                        </span>
                      ) : r.owed > 0 ? (
                        <button type="button" className="a-btn sm violet" disabled={busy === `s${r.trainerId}`}
                          onClick={() => void act(`s${r.trainerId}`, () => settleCut(r.trainerId, r.month), `${r.trainerName.split(' ')[0]}'s share marked paid`)}>Mark paid</button>
                      ) : <span className="a-sub">nothing owed</span>}
                    </td>
                  </tr>
                ))}
                {earnRows.length === 0 && <tr><td colSpan={5}><span className="a-sub">No active coaches.</span></td></tr>}
              </tbody>
            </table>
            <p className="a-sub" style={{ marginTop: 10 }}>Counted from coaching packages your coaches marked Received. Single 1-on-1 sessions are counted apart, below.</p>
          </>
        )}
      </section>

      {single && (
        <section className="a-card" data-single-share>
          <div className="a-ct">
            <h3><CalendarCheck size={15} />Single sessions</h3>
            {single.on && <small>{peso(single.amount)} {single.group === 'per_member' ? 'for each person in a session' : 'a session'}, paid the same day</small>}
          </div>
          {!single.on ? off('a share of single sessions', 'Off. Coaches keep all they are paid for single 1-on-1 sessions.', 'single') : (
            <>
              <table className="a-table" style={{ marginTop: 4 }}>
                <thead><tr><th>Day</th><th>Coach</th><th>Sessions</th><th>Owed</th><th>Paid</th><th /></tr></thead>
                <tbody>
                  {(singleDays ?? []).map((r) => {
                    const key = `${r.trainerId}${r.day}`;
                    return (
                      <tr key={key} data-single-row={key}>
                        <td>{dayLabel(r.day)}</td>
                        <td>{r.trainerName}</td>
                        <td>{r.sessions}</td>
                        <td>{r.owed > 0 ? <b>{peso(r.owed)}</b> : <span className="a-sub">none</span>}</td>
                        <td>{r.paid > 0 ? peso(r.paid) : <span className="a-sub">not yet</span>}</td>
                        <td style={{ textAlign: 'right' }}>
                          <span className="inline-flex items-center gap-2">
                            {r.owed > 0 && (
                              <button type="button" className="a-btn sm violet" disabled={busy === `g${key}`}
                                onClick={() => void act(`g${key}`, () => settleSingle(r.trainerId, r.day), `${r.trainerName.split(' ')[0]}'s ${dayLabel(r.day)} marked paid`)}>Mark paid</button>
                            )}
                            {r.paid > 0 && r.owed === 0 && <span className="a-pill v"><Check size={11} />Paid to the gym</span>}
                            {r.paid > 0 && isOwner && (
                              <button type="button" className="a-btn sm" disabled={busy === `h${key}`} aria-label={`Undo ${r.trainerName}'s single sessions for ${dayLabel(r.day)}`}
                                onClick={() => void act(`h${key}`, () => unsettleSingle(r.trainerId, r.day), 'Marked not paid')}><Undo2 size={13} /></button>
                            )}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {(singleDays ?? []).length === 0 && <tr><td colSpan={6}><span className="a-sub">No single sessions finished in the last 30 days.</span></td></tr>}
                </tbody>
              </table>
              <p className="a-sub" style={{ marginTop: 10 }}>Counts single 1-on-1 sessions that were held: not cancelled, not a no show, not paid at the desk and not part of a package. A session that ends after a day is marked paid shows as owed again.</p>
            </>
          )}
        </section>
      )}

      <section className="a-card" data-coach-dues>
        <div className="a-ct">
          <h3><Banknote size={15} />Coach dues</h3>
          {rules.duesOn && <small>{peso(rules.duesAmount)} a month{rules.duesSince ? ` since ${monthLabel(rules.duesSince)}` : ''}</small>}
        </div>
        {!rules.duesOn ? off('coach dues', 'Off. Coaches pay the gym nothing to train here.', 'dues') : (
          <>
            {months(duesMonths, dm, setDuesMonth, 'Dues month')}
            <table className="a-table" style={{ marginTop: 10 }}>
              <thead><tr><th>Coach</th><th>Due</th><th>Paid</th><th /></tr></thead>
              <tbody>
                {duesRows.map((r) => {
                  const late = behind.get(r.trainerId) ?? 0;
                  const open = recording?.trainerId === r.trainerId;
                  return (
                    <tr key={r.trainerId} data-dues-row={r.trainerId}>
                      <td>
                        {r.trainerName}
                        {late > 0 && <span className="a-pill a" style={{ marginLeft: 6 }} data-dues-behind>Behind · {late} month{late === 1 ? '' : 's'}</span>}
                      </td>
                      <td>{peso(r.due)}</td>
                      <td>{r.paid != null ? <>{peso(r.paid)} <span className="a-sub">· {DUES_METHODS.find((x) => x.key === r.method)?.label ?? r.method}</span></> : <span className="a-sub">not yet</span>}</td>
                      <td style={{ textAlign: 'right' }}>
                        {r.paid != null ? (
                          isOwner ? <button type="button" className="a-btn sm" disabled={busy === `d${r.trainerId}`} aria-label={`Undo ${r.trainerName}'s dues for ${monthLabel(r.month)}`}
                            onClick={() => void act(`d${r.trainerId}`, () => undoDues(r.trainerId, r.month), 'Payment removed')}><Undo2 size={13} /></button> : null
                        ) : open ? (
                          <span className="inline-flex items-center gap-1.5" data-dues-form>
                            <input className="a-input" style={{ width: 84 }} inputMode="decimal" aria-label="Amount paid" value={recording.amount}
                              onChange={(e) => setRecording({ ...recording, amount: e.target.value.replace(/[^0-9.]/g, '') })} />
                            <select className="a-input" aria-label="How it was paid" value={recording.method}
                              onChange={(e) => setRecording({ ...recording, method: e.target.value as DuesMethod })}>
                              {DUES_METHODS.map((x) => <option key={x.key} value={x.key}>{x.label}</option>)}
                            </select>
                            <button type="button" className="a-btn sm violet" disabled={busy === `r${r.trainerId}` || !(Number(recording.amount) > 0)}
                              onClick={() => void act(`r${r.trainerId}`, async () => { await recordDues(r.trainerId, r.month, Number(recording.amount), recording.method); setRecording(null); }, 'Dues recorded')}>Save</button>
                            <button type="button" className="a-btn sm" onClick={() => setRecording(null)}>Cancel</button>
                          </span>
                        ) : (
                          <button type="button" className="a-btn sm" onClick={() => setRecording({ trainerId: r.trainerId, amount: String(r.due), method: 'cash' })}>Record</button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {duesRows.length === 0 && <tr><td colSpan={4}><span className="a-sub">No active coaches.</span></td></tr>}
              </tbody>
            </table>
            <p className="a-sub" style={{ marginTop: 10 }}>Behind means a month before this one is unpaid. A coach behind still checks in and coaches.</p>
          </>
        )}
      </section>
      </div>
    </div>
  );
}
