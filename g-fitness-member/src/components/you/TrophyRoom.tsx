import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, Shield, Target, Trophy } from 'lucide-react';
import { RecordRow, RecordSection } from '../account/record';
import CenteredDialog from '../ui/CenteredDialog';
import { SkeletonList } from '../ui/Skeleton';
import { tierStyle, type AchievementDef } from '../../data/achievements';
import {
  catalogFor, getAchievementProgress, getProgression, levelLabel, listUnlocks, loadCatalogue,
  progressFraction, type AchievementProgress, type Progression,
} from '../../lib/api/achievements';
import { personalRecords, recordValue, type Record_ } from '../../lib/api/records';
import { storedSession } from '../../lib/offlineReads';
import { useGymApp } from '../../hooks/useGymApp';
import { usePointsOn } from '../../hooks/usePointsOn';
import { moduleOn } from '../../lib/gymApp';
import { AchievementCoin, achievementMetal } from './AchievementCoin';
import TrophyBoard from './TrophyBoard';
import './reward-theme.css';
import './trophy-room.css';
import './trophy-room-redesign.css';

const PREVIEW_COUNT = 6;

type Badge = { def: AchievementDef; unlockedOn?: string };
type Filter = 'earned' | 'locked';

const badgeTitle = ({ def, unlockedOn }: Badge) => def.secret && !unlockedOn ? 'Secret badge' : def.title;

function BadgeCoin({ badge, spin }: { badge: Badge; spin?: boolean }) {
  return <AchievementCoin def={badge.def} earned={!!badge.unlockedOn} spin={spin} />;
}

function BadgeShelf() {
  const navigate = useNavigate();
  const pointsOn = usePointsOn();
  const [badges, setBadges] = useState<Badge[] | null | undefined>(() => storedSession()?.user.id ? undefined : null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [progress, setProgress] = useState<Map<string, AchievementProgress> | null>(null);
  const [records, setRecords] = useState<Record_[]>([]);
  const [filter, setFilter] = useState<Filter>();
  const [detail, setDetail] = useState<Badge | null>(null);

  useEffect(() => {
    const uid = storedSession()?.user.id;
    if (!uid) return;
    let alive = true;
    void Promise.all([loadCatalogue(), listUnlocks(uid)]).then(([, unlocks]) => {
      if (!alive) return;
      const dates = new Map(unlocks.map(row => [row.achievement_key, row.unlocked_on]));
      setBadges(catalogFor('member').map(def => ({ def, unlockedOn: dates.get(def.key) })));
    }, () => { if (alive) setBadges(null); });
    void getAchievementProgress().then(rows => { if (alive) setProgress(rows); }, () => {});
    void personalRecords(uid).then(rows => {
      if (!alive) return;
      const names = new Set<string>();
      setRecords((rows ?? []).filter(row => {
        if (names.has(row.exerciseName)) return false;
        names.add(row.exerciseName);
        return true;
      }).slice(0, 3));
    }, () => {});
    return () => { alive = false; };
  }, [loadAttempt]);

  if (badges === undefined) return <div data-trophy-room><SkeletonList count={2} /></div>;

  const earned = (badges ?? []).filter(badge => badge.unlockedOn)
    .sort((a, b) => (b.unlockedOn ?? '').localeCompare(a.unlockedOn ?? ''));
  const locked = (badges ?? []).filter(badge => !badge.unlockedOn);
  const active = filter ?? (earned.length ? 'earned' : 'locked');
  const objectives = locked.filter(badge => !badge.def.secret && badge.def.ruleKind !== 'manual')
    .map(badge => ({ badge, fraction: progressFraction(progress?.get(badge.def.key)) }))
    .sort((a, b) => (b.fraction ?? -1) - (a.fraction ?? -1)).slice(0, 2);
  const hiddenDetail = detail?.def.secret && !detail.unlockedOn;

  return (
    <div className="trophy-room" data-trophy-room>
      {/* The top card is the trophy board (owner, 2026-12-07); with nothing to show it still says why. */}
      {badges?.length ? (
        <TrophyBoard badges={badges.map(badge => badge.def)} earned={def => !!badges.find(badge => badge.def.key === def.key)?.unlockedOn}
          latest={earned[0] ? { def: earned[0].def, on: new Date(earned[0].unlockedOn!).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) } : undefined}
          onOpen={def => setDetail(badges.find(badge => badge.def.key === def.key) ?? null)} />
      ) : (
        <section className="trophy-stage achievements-hero" aria-label="Your achievements">
          <div className="achievement-summary">
            <span className="achievement-eyebrow"><Trophy size={14} aria-hidden /> Your achievements</span>
            <p className="achievement-empty">{badges ? 'Your collection starts when your gym publishes badges.' : 'Your badges could not be loaded.'}</p>
            {badges === null && <button type="button" className="achievement-retry" onClick={() => setLoadAttempt(value => value + 1)}>Try again <ArrowRight size={14} aria-hidden /></button>}
          </div>
        </section>
      )}

      {objectives.length > 0 && (
        <section className="trophy-objectives" aria-label="Next to unlock">
          <p className="achievement-section-note">Keep building toward your next badge.</p>
          <div className="trophy-section-head"><h2><Target size={18} aria-hidden /> Next milestones</h2></div>
          {objectives.map(({ badge, fraction }) => (
            <div key={badge.def.key} className="trophy-objective" style={{ '--objective-metal': achievementMetal(badge.def, true) } as CSSProperties}>
              <button type="button" onClick={() => setDetail(badge)}>
                <span className="trophy-objective-icon"><badge.def.icon size={19} aria-hidden /></span>
                <span className="trophy-objective-copy"><strong>{badge.def.title}</strong><span>{badge.def.requirement}</span></span>
                <ArrowRight size={16} aria-hidden />
              </button>
              {fraction != null && (
                <div className="trophy-objective-progress">
                  <progress className="trophy-meter" value={Math.max(0, fraction)} max={1} aria-label={`${badge.def.title} progress`} />
                  <span aria-hidden="true">{Math.round(100 * Math.max(0, fraction))}%</span>
                </div>
              )}
            </div>
          ))}
        </section>
      )}

      <section className="trophy-collection" aria-label="Badge collection">
        <div className="trophy-section-head">
          <h2>Your collection</h2>
          <button type="button" className="trophy-link" onClick={() => navigate('/member/achievements')}>View all <ArrowRight size={15} aria-hidden /></button>
        </div>
        {badges && badges.length > 0 && (
          <>
            <div className="trophy-filters" role="group" aria-label="Badge status">
              <button type="button" aria-pressed={active === 'earned'} onClick={() => setFilter('earned')}>Earned <span>{earned.length}</span></button>
              <button type="button" aria-pressed={active === 'locked'} onClick={() => setFilter('locked')}>Locked <span>{locked.length}</span></button>
            </div>
            {/* Both lists share one cell so the box keeps the taller one's height whichever tab is on (owner, 2026-12-07). */}
            <div className="trophy-panes">
              {(['earned', 'locked'] as const).map((kind) => {
                const list = kind === 'earned' ? earned : locked;
                const on = kind === active;
                return (
                  <div key={kind} className="trophy-pane" aria-hidden={!on} inert={!on} data-on={on}>
                    <ul className="trophy-shelf">
                      {list.slice(0, PREVIEW_COUNT).map(badge => (
                        <li key={badge.def.key}>
                          <button type="button" className="trophy-tile" data-earned={!!badge.unlockedOn} style={{ '--tile-metal': achievementMetal(badge.def, !!badge.unlockedOn) } as CSSProperties} onClick={() => setDetail(badge)}>
                            <BadgeCoin badge={badge} />
                            <strong>{badgeTitle(badge)}</strong>
                            <span>{badge.def.secret && !badge.unlockedOn ? 'Hidden' : tierStyle(badge.def.tier).label}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                    {list.length === 0 && <p className="trophy-meta">{kind === 'earned' ? 'Your earned badges will appear here.' : 'You’ve earned every badge in this collection.'}</p>}
                    {list.length > PREVIEW_COUNT && (
                      <button type="button" className="trophy-link" onClick={() => navigate(`/member/achievements?show=${kind}`)}>
                        See all {list.length} {kind} badges <ArrowRight size={15} aria-hidden />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
        {badges?.length === 0 && <p className="trophy-meta">Your gym hasn’t published any badges yet.</p>}
      </section>

      {records.length > 0 && (
        <div className="achievement-record-document pr-document">
          <RecordSection id="achievement-records" number="01" title="Personal records" action={{ label: 'View all', to: '/member/records/all' }}>
            <div className="achievement-record-columns" aria-hidden="true"><span>Exercise</span><span>Personal best</span></div>
            <dl className="pr-fields achievement-best-list">
              {records.map(row => (
                <RecordRow key={row.id} label={row.exerciseName} value={recordValue(row.kind, row.value)} />
              ))}
            </dl>
          </RecordSection>
        </div>
      )}

      <CenteredDialog open={!!detail} onClose={() => setDetail(null)} className="trophy-dialog" title={detail ? badgeTitle(detail) : ''}>
        {detail && (
          <div className="trophy-detail">
            <BadgeCoin badge={detail} spin />
            <p className="trophy-detail-status">{hiddenDetail ? 'Locked' : `${detail.unlockedOn ? 'Earned' : 'Locked'} · ${tierStyle(detail.def.tier).label}`}</p>
            <p>{hiddenDetail ? 'The badge and its requirements will be revealed when you earn it.' : detail.unlockedOn ? detail.def.description : detail.def.requirement}</p>
            {!hiddenDetail && pointsOn && (detail.def.points ?? 0) > 0 && (
              <p className="trophy-reward">{detail.def.points} points {detail.unlockedOn ? 'earned' : 'on unlock'}</p>
            )}
            {detail.unlockedOn && <p className="trophy-meta">Unlocked {new Date(detail.unlockedOn).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' })}</p>}
          </div>
        )}
      </CenteredDialog>
    </div>
  );
}

function TrainingLevel() {
  const navigate = useNavigate();
  const [prog, setProg] = useState<Progression | null>(null);

  useEffect(() => {
    let alive = true;
    void getProgression().then(value => { if (alive) setProg(value); }, () => {});
    return () => { alive = false; };
  }, []);

  if (!prog) return null;
  const requirements = prog.nextLevel ? [
    { label: 'Training days', have: prog.trainingDays, need: prog.nextDays },
    { label: 'Consistent weeks', have: prog.consistentWeeks, need: prog.nextWeeks },
  ] : [];

  return (
    <div className="achievement-record-document achievement-level-document pr-document">
      <RecordSection id="achievement-level" number="02" title="Training level" action={{ label: 'Level details', onClick: () => navigate('/member/achievements') }}>
        <div className="achievement-level-summary">
          <span className="achievement-level-emblem"><Shield size={25} strokeWidth={1.5} aria-hidden /></span>
          <div><p>Current level</p><h3>{levelLabel(prog.level)}</h3></div>
        </div>
        <dl className="achievement-level-stats">
          <div><dt>Training days</dt><dd>{prog.trainingDays.toLocaleString()}</dd></div>
          <div><dt>Consistent weeks</dt><dd>{prog.consistentWeeks.toLocaleString()}</dd></div>
        </dl>
        {prog.nextLevel && <p className="achievement-next-level">Working toward <strong>{levelLabel(prog.nextLevel)}</strong></p>}
      {requirements.map(({ label, have, need }) => need != null && need > 0 && (
        <div className="trophy-level-meter" key={label}>
          <span>{label}</span><span>{have} / {need}</span>
          <progress className="trophy-meter" value={Math.min(have, need)} max={need} aria-label={label} />
        </div>
      ))}
      </RecordSection>
    </div>
  );
}

export default function TrophyRoom({ part }: { part: 'level' | 'shelf' }) {
  const app = useGymApp();
  if (part === 'level') return moduleOn(app, 'progress') ? <TrainingLevel /> : null;
  return <BadgeShelf />;
}
