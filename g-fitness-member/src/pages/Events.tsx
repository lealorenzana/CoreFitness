import { ArrowUp, CalendarBlank, Check, MapPin } from '@phosphor-icons/react';
import { useUrlState } from '../hooks/useUrlState';
import { useCallback, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { usePaged } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import { useNavigate, useSearchParams } from 'react-router-dom';

import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import {
  eventHeadcounts, listEvents, listRegistrations, registerForEvent, cancelRegistration,
  eventStatus, type EventRow, type EventStatus,
} from '../lib/api/events';
import { getCurrentMemberId } from '../services/bookingService';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton, ProgressBar, StatusPill, TextTabs } from '../components/ui/noc';
// The closing line's style lives with PageHero.
import '../components/ui/page-hero.css';
import './events.css';
import './sessions.css';
import './profile-record.css';
import './inbox-record.css';
import './events-record.css';

/**
 * Gym events — the real `events` table (migration 0014).
 *
 * This page was the **last piece of mock data in either app**, missed by the
 * audit that declared them all migrated. It carried six invented events with
 * 2024 dates, made-up headcounts ("15/25 attending"), and one hardcoded
 * `isRegistered: true` — so it told every member they were signed up for a
 * nutrition workshop that never existed. Meanwhile the admin Events page,
 * reading the same database, correctly showed "No events yet".
 *
 * Two other lies went with it:
 *
 *   * **Register Now** only flipped local state. Reloading undid it, and the
 *     gym never heard about it. It now writes an `event_registrations` row.
 *   * **Share and Remind** toasted "link copied!" and "Reminder set!" while
 *     copying nothing and setting nothing. Both are gone — there is no
 *     per-event URL to share and no event-reminder job to hook into.
 *
 * The old category filters (Classes / Workshops / Competitions / Social) are
 * gone too: `events` has no category column, so those were four filters over a
 * taxonomy that does not exist. The tabs now split on `eventStatus`, which is
 * derived from real columns.
 *
 * Redesigned 2026-12-04 (owner: "I don't like the bento grid"): an agenda. The next event is a poster, the rest are
 * ticket stubs by month, and a tap opens the whole event as its own page (`?event=`), where you register or cancel.
 */

type Tab = 'upcoming' | 'mine' | 'past';
type Item = { event: EventRow; status: EventStatus };

const time = (d: Date) => d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
const span = (e: EventRow) => {
  const start = new Date(e.starts_at);
  return `${time(start)} to ${time(new Date(start.getTime() + e.duration_minutes * 60_000))}`;
};
// NULL fee is free; 0 is deliberately priced at zero. "Free" for a 0 peso event would erase a decision the gym made.
const fee = (e: EventRow) => (e.fee == null ? 'Free' : `₱${Number(e.fee).toLocaleString('en-PH')}`);
const monthKey = (d: Date) => `${d.getFullYear()}-${d.getMonth()}`;

export default function Events() {
  const navigate = useNavigate();
  const [events, setEvents] = useState<EventRow[]>([]);
  const [counts, setCounts] = useState<Map<string, number>>(new Map());
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [memberId, setMemberId] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  // One event opens as its own full page (owner, 2026-12-04: no floating sheet), kept in the address and pushed,
  // so Back returns to the list and a link to it works.
  const [params, setParams] = useSearchParams();
  const openId = params.get('event');
  const setOpenId = (id: string) => {
    document.querySelector('main')?.scrollTo({ top: 0 });
    setParams((old) => { const p = new URLSearchParams(old); p.set('event', id); return p; });
  };
  const [tab, setTab] = useUrlState<Tab>('show', 'upcoming', ['upcoming', 'mine', 'past']);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const id = await getCurrentMemberId();
      setMemberId(id);
      const [rows, regs, heads] = await Promise.all([listEvents(), listRegistrations(), eventHeadcounts()]);

      // Headcounts are counted from the registrations at read time, never a stored column that drifts. A member sees
      // only their own row, so the gym's count comes from SQL (0309); before it, the rows we can see.
      const tally = heads ?? new Map<string, number>();
      if (!heads) for (const r of regs) tally.set(r.event_id, (tally.get(r.event_id) ?? 0) + 1);

      setEvents(rows);
      setCounts(tally);
      setMine(new Set(regs.filter((r) => r.member_id === id).map((r) => r.event_id)));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not load events'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const toggle = async (event: EventRow) => {
    if (!memberId || busy) return;
    const registered = mine.has(event.id);
    setBusy(event.id);

    // Optimistic, then reconciled from the server on failure — the headcount
    // is a number other members are reading too.
    setMine((s) => {
      const next = new Set(s);
      if (registered) next.delete(event.id); else next.add(event.id);
      return next;
    });
    setCounts((c) => {
      const next = new Map(c);
      next.set(event.id, Math.max(0, (next.get(event.id) ?? 0) + (registered ? -1 : 1)));
      return next;
    });

    try {
      if (registered) await cancelRegistration(event.id, memberId);
      else await registerForEvent(event.id, memberId);
      toast.success(registered ? 'Registration cancelled' : `You're going to ${event.title}`);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not update your registration'));
      void load();
    } finally {
      setBusy(null);
    }
  };

  const visible = useMemo<Item[]>(() => {
    const withStatus = events.map((e) => ({ event: e, status: eventStatus(e) }));
    const live = (x: { status: string }) => x.status === 'Upcoming' || x.status === 'Ongoing';
    // Going means still to come: a finished event you registered for lives on Past, which says "You were registered".
    if (tab === 'mine') return withStatus.filter((x) => mine.has(x.event.id) && live(x)).reverse();
    if (tab === 'past') {
      return withStatus.filter((x) => x.status === 'Completed' || x.status === 'Cancelled');
    }
    // Ongoing counts as upcoming — an event happening right now is the most
    // relevant thing on the screen, not history.
    return withStatus
      .filter(live)
      .reverse() // listEvents is newest-first; soonest-first reads better here.
      // Featured events rise to the top, and *only* within upcoming: pinning a
      // finished event above a live one would be worse than not pinning at all.
      // Sorted after the reverse so soonest-first still holds inside each group.
      .sort((a, b) => Number(b.event.is_featured) - Number(a.event.is_featured));
  }, [events, mine, tab]);
  // Each tab shows how many events it holds, counted from the rows just loaded, never a stored number.
  const tally = useMemo(() => {
    const n = { upcoming: 0, mine: 0, past: 0 };
    for (const e of events) {
      const st = eventStatus(e);
      if (st === 'Upcoming' || st === 'Ongoing') { n.upcoming += 1; if (mine.has(e.id)) n.mine += 1; } else n.past += 1;
    }
    return n;
  }, [events, mine]);
  // Twenty to a page; a new tab starts on page 1.
  const paged = usePaged(visible, undefined, tab);
  // The first upcoming event, on the first page, is the poster; everything else is a stub.
  const poster = tab === 'upcoming' && paged.page === 1 ? paged.rows[0] ?? null : null;
  const stubs = poster ? paged.rows.slice(1) : paged.rows;
  const openRow = openId ? events.find((e) => e.id === openId) ?? null : null;
  const open = openRow ? { event: openRow, status: eventStatus(openRow) } : null;

  const facts = (e: EventRow) => {
    const taken = counts.get(e.id) ?? 0;
    const going = mine.has(e.id);
    return { taken, going, full: taken >= e.capacity && !going, left: Math.max(0, e.capacity - taken) };
  };
  const placesWord = (n: number) => `${n} ${n === 1 ? 'place' : 'places'} left`;

  // ── One event, whole, as a page ──
  if (openId && (loading || open)) {
    if (!open) return <Page className="ev-page"><SkeletonList count={3} /></Page>;
    const { event, status } = open;
    const f = facts(event);
    const start = new Date(event.starts_at);
    const closed = status === 'Completed' || status === 'Cancelled';
    return (
      <Page className="sessions-page profile-record-page inbox-record-page ev-page ev-detail ev-record-page">
        <PageTitle back hub={false} fallback="/member/events" title="Event" />
        <section className="ev-poster ev-detail-hero" data-photo={event.image_url ? '' : undefined}
          style={event.image_url ? { '--ev-photo': `url("${event.image_url}")` } as CSSProperties : undefined}>
          <div className="ev-poster-top">
            <span>{status === 'Ongoing' ? 'Happening now' : closed ? status : event.is_featured ? 'Featured' : 'Gym event'}</span>
            {f.going && !closed && <span className="ev-poster-going"><Check size={13} weight="bold" aria-hidden /> Going</span>}
          </div>
          <p className="ev-poster-date">
            {start.toLocaleDateString('en-US', { weekday: 'short' })} <b>{start.getDate()}</b> {start.toLocaleDateString('en-US', { month: 'short', year: 'numeric' })}
          </p>
          <h2>{event.title}</h2>
        </section>

        <ul className="ev-when">
          <li><CalendarBlank size={18} aria-hidden /><span><b>{start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</b>{span(event)}</span></li>
          {event.location && <li><MapPin size={18} aria-hidden /><span><b>{event.location}</b>Where it happens</span></li>}
        </ul>

        {event.description && <p className="ev-sheet-desc">{event.description}</p>}

        <dl className="ev-facts">
          <div><dt>Fee</dt><dd>{event.fee == null ? 'Free' : `${fee(event)}, paid at the desk`}</dd></div>
          {/* The three things that decide whether someone turns up (0057). Each is absent rather than shown empty. */}
          {([
            ['Who it is for', event.who_is_it_for],
            ['Bring', event.what_to_bring],
            ['Questions', event.contact],
          ] as const).filter(([, v]) => v).map(([label, value]) => (
            <div key={label}><dt>{label}</dt><dd>{value}</dd></div>
          ))}
        </dl>

        <div className="ev-places">
          <span>{closed ? 'Places' : f.full ? 'Full' : placesWord(f.left)}</span>
          <b>{f.taken} / {event.capacity}</b>
        </div>
        <ProgressBar style={{ marginTop: 7 }} fraction={event.capacity > 0 ? f.taken / event.capacity : null} />

        {closed ? (
          <p className="ev-detail-closed">
            {status === 'Cancelled' ? 'This event was cancelled.' : 'This event has finished.'}
            {f.going && status === 'Completed' && ' You were registered.'}
          </p>
        ) : (
          <div className="ev-action-bar">
            {f.going ? (
              <>
                <span className="ev-action-going"><Check size={15} weight="bold" aria-hidden /> You are going</span>
                <button type="button" className="ev-action-quiet" onClick={() => void toggle(event)} disabled={busy === event.id}>
                  {busy === event.id ? 'Saving…' : 'Cancel registration'}
                </button>
              </>
            ) : (
              <>
                <span>{f.full ? 'No places left' : `${placesWord(f.left)} · ${fee(event)}`}</span>
                <NocButton variant="action" onClick={() => void toggle(event)} disabled={busy === event.id || f.full}>
                  {busy === event.id ? 'Saving…' : f.full ? 'Full' : 'Register'}
                </NocButton>
              </>
            )}
          </div>
        )}
      </Page>
    );
  }

  return (
    <Page className="sessions-page profile-record-page inbox-record-page ev-page ev-record-page">
      <PageTitle back hub={false} fallback="/member/notifications" title="Gym events"
        action={
          // The other half of "what has the gym told me" — see NotificationsAll.
          <button onClick={() => navigate('/member/notifications')} style={{ fontSize: 13, color: 'var(--color-primary-300)' }}>
            Updates
          </button>
        } />

      <header className="inbox-document-head"><p className="pr-kind">Gym events</p><p className="pr-intro">Discover what is coming up, check your registrations and revisit past events.</p></header>
      <TextTabs<Tab> label="Events" active={tab} onChange={setTab}
        tabs={[
          // No number until the rows are in: a zero while loading would be a claim.
          { id: 'upcoming', label: 'Upcoming', count: loading ? undefined : tally.upcoming },
          { id: 'mine', label: 'I\'m going', count: loading ? undefined : tally.mine },
          { id: 'past', label: 'Past', count: loading ? undefined : tally.past },
        ]} />

      {loading ? (
        <SkeletonList count={3} />
      ) : visible.length === 0 ? (
        <div className="ev-empty">
          <span className="ev-empty-icon" aria-hidden><CalendarBlank size={26} weight="duotone" /></span>
          <p className="ev-empty-title">{tab === 'mine' ? 'Nothing booked' : tab === 'past' ? 'No past events' : 'Nothing scheduled'}</p>
          <p>{tab === 'mine'
            ? 'Register for an event and it appears here.'
            : tab === 'past' ? 'Events that have finished show up here.' : 'When the gym schedules something, it shows up here.'}</p>
        </div>
      ) : (
        <>
          {/* ── The next event, as a poster ── */}
          {poster && (() => {
            const { event, status } = poster;
            const f = facts(event);
            const start = new Date(event.starts_at);
            return (
              <section className="ev-poster" data-photo={event.image_url ? '' : undefined} aria-label={`Next up: ${event.title}`}
                style={event.image_url ? { '--ev-photo': `url("${event.image_url}")` } as CSSProperties : undefined}>
                <button type="button" className="ev-cover" onClick={() => setOpenId(event.id)} aria-label={`${event.title}, details`} />
                <div className="ev-poster-top">
                  <span>{status === 'Ongoing' ? 'Happening now' : event.is_featured ? 'Featured' : 'Next up'}</span>
                  {f.going && <span className="ev-poster-going"><Check size={13} weight="bold" aria-hidden /> Going</span>}
                </div>
                <p className="ev-poster-date">
                  {start.toLocaleDateString('en-US', { weekday: 'short' })} <b>{start.getDate()}</b> {start.toLocaleDateString('en-US', { month: 'short' })}
                </p>
                <h2>{event.title}</h2>
                <p className="ev-poster-meta">{span(event)}{event.location ? ` · ${event.location}` : ''}</p>
                <div className="ev-poster-foot">
                  <span>{f.full ? 'Full' : placesWord(f.left)} · {fee(event)}</span>
                  {f.going ? (
                    <button type="button" className="ev-poster-btn is-ghost" onClick={() => setOpenId(event.id)}>Details</button>
                  ) : (
                    <button type="button" className="ev-poster-btn" disabled={busy === event.id || f.full} onClick={() => void toggle(event)}>
                      {busy === event.id ? 'Saving…' : f.full ? 'Full' : 'Register'}
                    </button>
                  )}
                </div>
              </section>
            );
          })()}

          {/* ── The rest, as ticket stubs by month ── */}
          {stubs.length > 0 && (
            <ol className="ev-agenda">
              {stubs.map(({ event, status }, i) => {
                const f = facts(event);
                const start = new Date(event.starts_at);
                const closed = status === 'Completed' || status === 'Cancelled';
                // The first stub always names its month, so the list under the poster has a heading.
                const prev = i > 0 ? new Date(stubs[i - 1].event.starts_at) : null;
                const newMonth = !prev || monthKey(prev) !== monthKey(start);
                return (
                  <li key={event.id}>
                    {newMonth && (
                      <h3 className="ev-month">
                        {start.toLocaleDateString('en-US', start.getFullYear() === new Date().getFullYear() ? { month: 'long' } : { month: 'long', year: 'numeric' })}
                      </h3>
                    )}
                    <article className="ev-stub" data-going={f.going || undefined} data-closed={closed || undefined}>
                      <button type="button" className="ev-cover" onClick={() => setOpenId(event.id)} aria-label={`${event.title}, details`} />
                      <span className="ev-stub-date" aria-hidden>
                        <small>{start.toLocaleDateString('en-US', { weekday: 'short' })}</small>
                        <b>{start.getDate()}</b>
                      </span>
                      <span className="ev-stub-body">
                        <strong>{event.title}</strong>
                        <span className="ev-stub-meta" data-live={status === 'Ongoing' || undefined}>
                          <span className="sr-only">{start.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}, </span>
                          {status === 'Ongoing' ? 'Now · ' : ''}{time(start)}{event.location ? ` · ${event.location}` : ''}
                        </span>
                        <span className="ev-stub-foot">
                          {closed ? <StatusPill label={status} tone="muted" />
                            : <span>{f.full ? 'Full' : placesWord(f.left)} · {fee(event)}</span>}
                        </span>
                      </span>
                      {/* A full event shows no button: its line already says Full. */}
                      {!closed && (f.going ? (
                        <span className="ev-chip is-going"><Check size={13} weight="bold" aria-hidden /> Going</span>
                      ) : !f.full && (
                        <button type="button" className="ev-chip" disabled={busy === event.id} onClick={() => void toggle(event)}>
                          {busy === event.id ? 'Saving…' : 'Register'}
                        </button>
                      ))}
                      {closed && f.going && status === 'Completed' && <span className="ev-chip is-was">Went</span>}
                    </article>
                  </li>
                );
              })}
            </ol>
          )}

          <Pager page={paged.page} pages={paged.pages} total={paged.total}
            noun={paged.total === 1 ? 'event' : 'events'} onPage={paged.setPage} />
        </>
      )}

      {!loading && events.length > 0 && tab === 'upcoming' && (
        <p className="ev-note">Registering tells the gym to expect you, so they can cater for the right number.</p>
      )}
      {!loading && visible.length > 0 && (
        <button type="button" className="ev-top"
          onClick={(e) => e.currentTarget.closest('main')?.scrollTo({ top: 0, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })}>
          Back to top <ArrowUp size={15} weight="bold" aria-hidden />
        </button>
      )}
      {!loading && <p className="page-ending">See you there.</p>}

    </Page>
  );
}
