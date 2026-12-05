import { useState, useEffect, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { FlagCheckered, Trophy, WarningCircle } from '@phosphor-icons/react';
import { Medal } from '../components/ui/lively';
import { Page, PageTitle } from '../components/ui/page';
import { SeeAll, StatusPill } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import FeatureLock from '../components/ui/FeatureLock';
import { RecordHead, RecordSection } from '../components/account/record';
import { useGymApp } from '../hooks/useGymApp';
import { moduleOn, pointsWord } from '../lib/gymApp';
import { getCurrentMemberId } from '../services/bookingService';
import { listChallenges, joinChallenge, leaveChallenge, type Challenge } from '../lib/api/challenges';
import { errorMessage } from '../utils/errorMessage';
import './sessions.css';
import './account-settings.css';
import './rewards-record.css';

/**
 * Gym challenges (migration 0052), drawn as a record like Profile (owner, 2026-12-05: no cards).
 *
 * ## The progress ring is the whole feature
 *
 * Nobody ticks anything off. The number in each ring is counted from real
 * check-ins and workout logs inside the challenge's own window, so a member can
 * trust it and cannot inflate it. A count that cannot be computed shows no ring
 * and says so rather than 0: "you have done nothing" is a claim, and a wrong one
 * here would be discouraging for no reason.
 *
 * ## There is no leaderboard, deliberately
 *
 * Ranking participants would publish one member's attendance to another. 0032
 * exists precisely because members choose what is shared, and a leaderboard
 * would quietly override that choice for everyone who joined.
 */

function daysLeft(endsOn: string): number {
  const end = new Date(`${endsOn}T23:59:59+08:00`).getTime();
  return Math.max(0, Math.ceil((end - Date.now()) / 86_400_000));
}

/**
 * `completedOnly` is the Completed challenges page (/member/challenges/completed): finished ones are a record on
 * their own page. `embedded`: drawn as Rewards' Challenges tab (simplify, 2026-10-28), no title of its own.
 */
export default function Challenges({ completedOnly = false, embedded = false }: { completedOnly?: boolean; embedded?: boolean }) {
  const gymApp = useGymApp();
  const navigate = useNavigate();
  const [memberId, setMemberId] = useState<string | null>(null);
  const [items, setItems] = useState<Challenge[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async (id: string) => {
    setItems(await listChallenges(id));
  }, []);

  useEffect(() => {
    let alive = true;
    (async () => {
      try {
        const id = await getCurrentMemberId();
        if (!id) throw new Error('Could not identify your account.');
        if (!alive) return;
        setMemberId(id);
        await load(id);
      } catch (err) {
        if (alive) setError(errorMessage(err));
      } finally {
        if (alive) setLoading(false);
      }
    })();
    return () => { alive = false; };
  }, [load]);

  const toggle = async (c: Challenge) => {
    // `busy` guards a double tap, which would send two joins.
    if (!memberId || busy) return;
    setBusy(c.id);
    setError(null);
    try {
      if (c.joined) await leaveChallenge(c.id, memberId);
      else await joinChallenge(c.id, memberId);
      await load(memberId);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(null);
    }
  };

  // Weekly quests have their own switch (0141).
  const quests = moduleOn(gymApp, 'quests');
  const pointsOn = moduleOn(gymApp, 'points');
  const unit = pointsWord(gymApp, true);
  const done = items.filter((c) => c.completedOn != null && (quests || !c.isQuest));
  /**
   * In progress, then available, then finished. Order within each is left exactly as the query returned it: the gym
   * decides what is featured, and re-sorting here would quietly override that.
   */
  const groups = completedOnly
    ? [{ key: 'done', label: 'Completed', rows: done }]
    : [
      // This week's quests (0123) lead: everyone is in them already.
      { key: 'quests', label: 'This week’s quests', rows: quests ? items.filter((c) => c.isQuest && c.completedOn == null) : [] },
      { key: 'active', label: 'In progress', rows: items.filter((c) => !c.isQuest && c.joined && c.completedOn == null) },
      { key: 'available', label: 'Open to join', rows: items.filter((c) => !c.isQuest && !c.joined && c.completedOn == null) },
    ].filter((g) => g.rows.length > 0);

  const row = (c: Challenge) => {
    const isDone = c.completedOn != null;
    const left = daysLeft(c.endsOn);
    const mine = (c.joined || c.isQuest) && !isDone;
    const toGo = c.progress == null ? null : Math.max(0, c.target - c.progress);
    // Close: two or fewer to go, or 80% there, said in amber, the action colour.
    const close = mine && toGo != null && toGo > 0 && (toGo <= 2 || (c.progress as number) / c.target >= 0.8);
    const shown = c.progress == null ? null : Math.min(c.progress, c.target);
    const bonus = c.rewardPoints > 0 && pointsOn
      ? (isDone ? `${c.rewardPoints} ${unit} earned` : `${c.rewardPoints} ${unit} when you finish`) : null;
    return (
      <li key={c.id} className="ch-row" data-joined={mine || undefined}>
        <span className="ch-lead" aria-hidden>
          {mine && shown != null ? (
            <span className={`ch-ring${close ? ' is-close' : ''}`} style={{ ['--p' as string]: `${Math.round((shown / Math.max(1, c.target)) * 100)}%` }}>
              <b className="tabular-nums">{shown}</b><small>of {c.target}</small>
            </span>
          ) : c.imageUrl ? (
            <img src={c.imageUrl} alt="" loading="lazy" className="ch-thumb" />
          ) : (
            <span className="ch-icon">{isDone ? <FlagCheckered size={22} weight="fill" /> : <Trophy size={22} />}</span>
          )}
        </span>
        <span className="ch-body">
          <span className="ch-title">{c.title}</span>
          {c.description && <span className="ch-desc">{c.description}</span>}
          {mine && (
            <span className="ch-count">
              {c.metricLabel}: {c.progress == null ? 'not counted yet' : `${shown} of ${c.target}`}
            </span>
          )}
          {close && <span className="ch-close" data-close>{toGo} more and it is yours</span>}
          {mine && c.progress == null && (
            <span className="ch-unknown">Your progress could not be counted just now. This is unknown, not zero.</span>
          )}
          <span className="ch-meta">
            {isDone ? <StatusPill label="Done" tone="structure" />
              : <span className={`ch-left${close ? ' is-close' : ''}`} data-days-left>{left === 0 ? 'Ends today' : `${left} day${left === 1 ? '' : 's'} left`}</span>}
            {bonus && <span className="ch-bonus">{bonus}</span>}
          </span>
        </span>
        {!isDone && !c.isQuest && (
          c.joined ? (
            <button type="button" className="ch-act ch-leave" disabled={busy === c.id} onClick={() => void toggle(c)}>
              {busy === c.id ? 'Leaving' : 'Leave'}
            </button>
          ) : (
            <button type="button" className="ch-act ch-join" disabled={busy === c.id} aria-label={`Join ${c.title}`} onClick={() => void toggle(c)}>
              {busy === c.id ? 'Joining' : 'Join'}
            </button>
          )
        )}
      </li>
    );
  };

  let n = 0;
  const num = () => String(++n).padStart(2, '0');

  const body = loading ? <SkeletonList count={3} /> : (
    <FeatureLock feature="challenges" context={null}>
      <article className="pr-document rewards-record" aria-labelledby="pr-doc-title">
        {completedOnly ? (
          <RecordHead kind="Challenges" title="What you finished">
            Every challenge you complete stays here as a record.
          </RecordHead>
        ) : (
          <RecordHead kind="Challenges" title="Train for a goal">
            Join a challenge and your check ins and workouts count toward it on their own.
          </RecordHead>
        )}

        {error && (
          <p className="pr-read-error" role="alert"><WarningCircle size={15} aria-hidden /> {error}</p>
        )}

        {completedOnly && done.length === 0 ? (
          <p className="pr-section-note">None finished yet. A challenge you complete moves here and stays as a record.</p>
        ) : !completedOnly && items.length === 0 ? (
          <p className="pr-section-note">No challenges running right now. The gym adds these from time to time.</p>
        ) : groups.map((g) => (
          <RecordSection key={g.key} id={`ch-${g.key}`} number={num()} title={g.label}>
            {g.key === 'quests' && <p className="pr-section-note">Everyone at the gym is in these. They start over every week.</p>}
            <ul className="ch-list">{g.rows.map(row)}</ul>
          </RecordSection>
        ))}

        {!completedOnly && done.length > 0 && (
          <RecordSection id="ch-done" number={num()} title="Completed">
            {/* What you finished, as a row of medals; the full record is its own page. */}
            <div className="lv-shelf" data-finished-medals>
              {done.slice(0, 6).map((c) => (
                <figure key={c.id}>
                  <Medal tier="var(--color-primary-300)" icon={FlagCheckered} size={60} />
                  <figcaption>{c.title}</figcaption>
                </figure>
              ))}
            </div>
            <SeeAll label="Completed challenges" count={done.length} onClick={() => navigate('/member/challenges/completed')} />
          </RecordSection>
        )}

        {!completedOnly && (
          <RecordSection id="ch-know" number={num()} title="Good to know">
            <ul className="pr-list">
              <li>Your progress is counted from your real check ins and workouts between the challenge&rsquo;s dates. Nobody ticks anything off.</li>
              {pointsOn && <li>Finish one and its {unit} are added to your balance on their own.</li>}
              <li>You can leave a challenge any time before you finish it.</li>
              <li>There is no leaderboard. Nobody else sees your progress.</li>
            </ul>
          </RecordSection>
        )}
      </article>
    </FeatureLock>
  );

  if (embedded) return body;
  return (
    <Page className="sessions-page profile-record-page account-settings-page">
      {completedOnly
        ? <PageTitle back hub={false} fallback="/member/rewards?tab=challenges" title="Completed challenges" />
        : <PageTitle back hub={false} title="Challenges" />}
      {body}
    </Page>
  );
}
