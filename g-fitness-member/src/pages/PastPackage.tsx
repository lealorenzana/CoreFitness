import { useEffect, useMemo, useState } from 'react';
import { useParams, useSearchParams } from 'react-router-dom';
import { ArrowClockwise } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import Avatar from '../components/ui/Avatar';
import { RecordRow as Row, RecordSection as Section } from '../components/account/record';
import TimelineTab from '../components/rooms/TimelineTab';
import ClassworkTab from '../components/rooms/ClassworkTab';
import { myRooms, type Room } from '../lib/api/rooms';
import { monthsLabel, myCoachings, pastPackage, peso, type PastPackage as Past } from '../lib/api/coaching';
import { dayTotals } from '../lib/api/mealPlans';
import { useT } from '../lib/i18n';
import './profile-record.css';
import './past-package.css';

type Tab = 'chat' | 'classwork' | 'sessions' | 'meals' | 'ended';
const day = (ymd: string | null) => ymd ? new Date(`${ymd}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : 'Not set';
const at = (iso: string | null) => iso ? new Date(iso).toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric' }) : '';
const dateOf = (iso: string) => new Date(iso).toLocaleDateString('en-PH', { weekday: 'short', month: 'short', day: 'numeric' });
const timeOf = (iso: string) => new Date(iso).toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit' });

/**
 * A finished package, read only (owner, 2026-12-07; 0312), the same screen for its member and its coach, laid out
 * as an open record like Profile (owner, 2026-12-07): a black header, the person, a section picker, then label and
 * value rows. Chat and classwork show only what falls in the package's dates (a pt room is reused for every
 * package with the same coach). Nothing here can be written.
 */
export default function PastPackage({ mode }: { mode: 'member' | 'trainer' }) {
  const t = useT();
  const { id = '' } = useParams();
  const [params, setParams] = useSearchParams();
  const [state, setState] = useState<{ pkg: Past; room: Room | null; photo: string | null } | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    void (async () => {
      try {
        const [pkg, rooms, list] = await Promise.all([pastPackage(id), myRooms().catch(() => undefined), myCoachings().catch(() => null)]);
        if (!live) return;
        const row = (list ?? []).find((c) => c.id === id);
        setFailed(false);
        setState(pkg ? {
          pkg,
          room: pkg.room_id ? (rooms ?? []).find((r) => r.id === pkg.room_id) ?? null : null,
          photo: (mode === 'member' ? row?.trainerPhoto : row?.memberPhoto) ?? null,
        } : null);
      } catch { if (live) { setFailed(true); setState(null); } }
    })();
    return () => { live = false; };
  }, [id, attempt, mode]);
  // One object per load, so the tabs' loads do not rerun on every render.
  const within = useMemo(() => state ? { from: state.pkg.from, to: state.pkg.to } : undefined, [state]);

  const fallback = mode === 'member' ? '/member/coaching-history' : '/trainer/packages?tab=ended';
  const title = <PageTitle back hub={false} fallback={fallback} title="Past package" />;
  if (state === undefined) return <Page className="sessions-page profile-record-page past-package-page">{title}<SkeletonList /></Page>;
  if (state === null) {
    return (
      <Page className="sessions-page profile-record-page past-package-page">
        {title}
        <div className="pr-read-error" role={failed ? 'alert' : 'status'}>
          <p>{failed ? 'This package could not be loaded.' : 'This package is not yours, or it has not finished yet.'}</p>
          {failed && <button type="button" onClick={() => { setState(undefined); setAttempt((n) => n + 1); }}><ArrowClockwise size={14} aria-hidden />Try again</button>}
        </div>
      </Page>
    );
  }

  const { pkg, room, photo } = state;
  const other = mode === 'member' ? { id: pkg.trainer_id, name: pkg.trainer } : { id: pkg.member_id, name: pkg.member };
  const sections: [Tab, string][] = [
    ['chat', 'Chat'],
    ...(room ? [['classwork', 'Classwork'] as [Tab, string]] : []),
    ['sessions', 'Sessions'],
    ...(pkg.meal_plan ? [['meals', 'Meal plan'] as [Tab, string]] : []),
    ['ended', 'How it ended'],
  ];
  const wanted = params.get('tab') as Tab | null;
  const tab: Tab = sections.some(([s]) => s === wanted) ? (wanted as Tab) : 'chat';
  const number = (s: Tab) => String(sections.findIndex(([x]) => x === s) + 1).padStart(2, '0');
  const word = pkg.status === 'ended' ? 'Ended' : 'Cancelled';
  const came = pkg.sessions.filter((s) => s.attended === 'came').length;
  const noShow = pkg.sessions.filter((s) => s.attended === 'no_show').length;
  const c = pkg.cancel;
  const meal = pkg.meal_plan;

  return (
    <Page className="sessions-page profile-record-page past-package-page">
      {title}
      <article className="pr-document" aria-labelledby="pp-name" data-past-package={pkg.status}>
        <header className="pr-head">
          <p className="pr-kind">{mode === 'member' ? 'Coaching package record' : 'Trainee package record'}</p>
          <div className="pr-identity">
            <Avatar name={other.name} photoUrl={photo} size={60} zoom={false} />
            <div>
              <h2 id="pp-name">{other.name}</h2>
              <p>{mode === 'member' ? 'Your coach' : 'Your trainee'} · {monthsLabel(pkg.months)} {pkg.kind === 'group' ? 'group coaching' : 'personal training'}</p>
              <p className="pr-membership-line">{word}{pkg.ended_at ? ` ${at(pkg.ended_at)}` : ''}<span aria-hidden> · </span>Read only</p>
            </div>
          </div>
          <p className="pr-intro">
            Everything from this package, kept as it was: messages, classwork, sessions{meal ? ', the meal plan' : ''} and how it ended. Nothing here can be changed.
          </p>
        </header>

        <nav className="pr-section-picker" aria-label="Package sections">
          {sections.map(([s, label]) => (
            <button type="button" key={s} aria-pressed={tab === s} aria-controls={tab === s ? `pr-${s}` : undefined}
              onClick={() => setParams(s === 'chat' ? {} : { tab: s }, { replace: true })}>
              {label}
            </button>
          ))}
        </nav>

        <Section id="chat" number={number('chat')} title={`Messages with ${other.name.split(' ')[0]}`} hidden={tab !== 'chat'}>
          <p className="pr-section-note">From {day(pkg.starts_on ?? pkg.from.slice(0, 10))} to {at(pkg.to) || day(pkg.ends_on)}.</p>
          <div className="pp-chat"><TimelineTab room={room} mode={mode} with={other} within={within} /></div>
        </Section>

        {room && (
          <Section id="classwork" number={number('classwork')} title="Classwork" hidden={tab !== 'classwork'}>
            <div className="pp-classwork"><ClassworkTab room={room} mode={mode} within={within} /></div>
          </Section>
        )}

        <Section id="sessions" number={number('sessions')} title="Sessions" hidden={tab !== 'sessions'}>
          <dl className="pr-fields">
            <Row label="Sessions held" value={String(pkg.sessions.length)} />
            <Row label="Came" value={String(came)} />
            <Row label="No shows" value={String(noShow)} />
          </dl>
          {pkg.sessions.length === 0
            ? <p className="pr-section-note">No sessions were held during this package.</p>
            : (
              <div className="pr-subsection">
                <h3>Each session</h3>
                <dl className="pr-fields">
                  {pkg.sessions.map((s) => (
                    <Row key={s.id} label={dateOf(s.starts_at)}
                      value={`${timeOf(s.starts_at)} · ${s.minutes} min`}
                      note={s.attended === 'came' ? 'Came' : s.attended === 'no_show' ? 'No show' : 'Not marked'} />
                  ))}
                </dl>
              </div>
            )}
        </Section>

        {meal && (
          <Section id="meals" number={number('meals')} title="Meal plan" hidden={tab !== 'meals'}>
            <dl className="pr-fields">
              <Row label="From" value={meal.coach ?? 'The coach'} />
              <Row label="Last changed" value={at(meal.updated_at)} note="Saved when the package ended. It can no longer be changed." />
            </dl>
            {meal.days.map((d) => {
              const tot = meal.numbers ? dayTotals(d) : null;
              return (
                <div className="pr-subsection" key={d.day} data-meal-day={d.day}>
                  <h3>{d.day}</h3>
                  {tot && <p className="pr-section-note">{tot.kcal} kcal · {tot.protein} g protein · {tot.carbs} g carbs · {tot.fat} g fat</p>}
                  <dl className="pr-fields">
                    {d.meals.map((m, i) => (
                      <Row key={i} label={m.slot} value={m.text}
                        note={meal.numbers && (m.kcal != null || m.protein != null)
                          ? [m.kcal != null && `${m.kcal} kcal`, m.protein != null && `${m.protein} g protein`, m.carbs != null && `${m.carbs} g carbs`, m.fat != null && `${m.fat} g fat`].filter(Boolean).join(' · ')
                          : undefined} />
                    ))}
                  </dl>
                </div>
              );
            })}
            {meal.note && <p className="pr-section-note" style={{ whiteSpace: 'pre-line' }}>{meal.note}</p>}
            <p className="pr-section-note" data-meal-disclaimer>
              {t('Your coach’s guidance, not medical advice. If you have a health condition, an allergy or an injury, check with a doctor or a dietitian first.')}
            </p>
          </Section>
        )}

        <Section id="ended" number={number('ended')} title="How it ended" hidden={tab !== 'ended'}>
          <dl className="pr-fields">
            <Row label="Status" value={word} note={pkg.ended_at ? `On ${at(pkg.ended_at)}` : undefined} />
            <Row label="Term" value={pkg.starts_on ? `${day(pkg.starts_on)} to ${day(pkg.ends_on)}` : 'It never started'} />
            {pkg.end_reason && <Row label="Reason" value={pkg.end_reason} />}
            {c && <Row label="Asked by" value={c.asked_by === 'member' ? 'The member' : 'The front desk'} />}
            {c && <Row label="Decision" value={`${c.status === 'approved' ? 'Approved' : 'Declined'}${c.decided_at ? ` ${at(c.decided_at)}` : ''}`} note={c.decision_note ?? undefined} />}
            {c?.status === 'approved' && (
              <Row label="Refund"
                value={c.refund_amount && c.refund_amount > 0 ? `${peso(Number(c.refund_amount))} from ${c.refund_by === 'coach' ? 'the coach' : 'the gym'}` : 'No refund was due'}
                note={c.refund_amount && c.refund_amount > 0 ? (c.refund_returned_at ? `Returned ${at(c.refund_returned_at)}` : 'Not returned yet') : undefined} />
            )}
          </dl>
        </Section>
      </article>
    </Page>
  );
}
