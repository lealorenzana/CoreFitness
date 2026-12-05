import { useEffect, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowRight, LockKeyhole, Shield, Sparkles, Target, TrendingUp, Trophy, type LucideIcon } from 'lucide-react';
import CenteredDialog from '../ui/CenteredDialog';
import { SkeletonList } from '../ui/Skeleton';
import { ACHIEVEMENT_ICONS, tierStyle, type AchievementDef } from '../../data/achievements';
import {
  catalogFor, getAchievementProgress, getProgression, LEVEL_ACCENT, levelLabel, listUnlocks, loadCatalogue,
  progressFraction, type AchievementProgress, type Progression,
} from '../../lib/api/achievements';
import { personalRecords, recordValue, type Record_ } from '../../lib/api/records';
import { storedSession } from '../../lib/offlineReads';
import { useGymApp } from '../../hooks/useGymApp';
import { usePointsOn } from '../../hooks/usePointsOn';
import { moduleOn } from '../../lib/gymApp';
import './trophy-room.css';

const EDGE_LAYERS = Array.from({ length: 15 }, (_, index) => index);
const PREVIEW_COUNT = 6;
const COMPLETION_SEGMENTS = 10;

// Column order of the 16px tiles in achievement-pixels.png.
const PIXEL_SOURCE: Record<string, LucideIcon> = { ...ACHIEVEMENT_ICONS, LockKeyhole, TrendingUp };
const PIXEL_ICONS = (
  'Award CalendarCheck CalendarHeart ClipboardList Crown Dumbbell Flame Footprints Gem Gift ' +
  'GraduationCap Handshake Heart HeartHandshake Medal Moon Mountain PartyPopper Repeat Rocket Ruler ' +
  'Shapes Shield Smile Sparkles Star Sunrise Swords Target ThumbsUp Timer Trophy UserCheck Users Zap LockKeyhole TrendingUp'
).split(' ').map(name => PIXEL_SOURCE[name]);

type Badge = { def: AchievementDef; unlockedOn?: string };
type Filter = 'earned' | 'locked';

const badgeTitle = ({ def, unlockedOn }: Badge) => def.secret && !unlockedOn ? 'Secret badge' : def.title;
const badgeMetal = (badge: Badge) => {
  if (badge.unlockedOn) return tierStyle(badge.def.tier).ring;
  if (badge.def.secret) return '#677287';
  return `color-mix(in srgb, ${tierStyle(badge.def.tier).ring} 48%, #677287)`;
};

function PixelIcon({ icon }: { icon: LucideIcon }) {
  const position = Math.max(0, PIXEL_ICONS.indexOf(icon));
  return <span className="trophy-pixel-icon" aria-hidden="true" style={{
    backgroundSize: `${PIXEL_ICONS.length * 100}% 100%`,
    backgroundPositionX: `${position * 100 / (PIXEL_ICONS.length - 1)}%`,
  }} />;
}

function Coin({ icon, metal, spin = false }: { icon: LucideIcon; metal: string; spin?: boolean }) {
  return (
    <span className="trophy-coin" data-spin={spin || undefined} aria-hidden="true" style={{ '--coin-metal': metal } as CSSProperties}>
      <span className="trophy-coin-spin">
        {EDGE_LAYERS.map(index => (
          <i key={index} className="trophy-coin-edge" style={{ '--edge-position': index / (EDGE_LAYERS.length - 1) - .5 } as CSSProperties} />
        ))}
        <span className="trophy-coin-face"><PixelIcon icon={icon} /></span>
        <span className="trophy-coin-face trophy-coin-back"><PixelIcon icon={icon} /></span>
      </span>
    </span>
  );
}

function BadgeCoin({ badge, spin }: { badge: Badge; spin?: boolean }) {
  return <Coin icon={badge.def.secret && !badge.unlockedOn ? LockKeyhole : badge.def.icon} metal={badgeMetal(badge)} spin={spin} />;
}

function BadgeShelf() {
  const navigate = useNavigate();
  const pointsOn = usePointsOn();
  const [badges, setBadges] = useState<Badge[] | null>();
  const [progress, setProgress] = useState<Map<string, AchievementProgress> | null>(null);
  const [records, setRecords] = useState<Record_[]>([]);
  const [filter, setFilter] = useState<Filter>();
  const [detail, setDetail] = useState<Badge | null>(null);

  useEffect(() => {
    const uid = storedSession()?.user.id;
    if (!uid) { setBadges(null); return; }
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
  }, []);

  if (badges === undefined) return <div data-trophy-room><SkeletonList count={2} /></div>;

  const earned = (badges ?? []).filter(badge => badge.unlockedOn)
    .sort((a, b) => (b.unlockedOn ?? '').localeCompare(a.unlockedOn ?? ''));
  const locked = (badges ?? []).filter(badge => !badge.unlockedOn);
  const active = filter ?? (earned.length ? 'earned' : 'locked');
  const visible = active === 'earned' ? earned : locked;
  const featured = earned[0] ?? locked.find(badge => !badge.def.secret) ?? locked[0];
  const objectives = locked.filter(badge => !badge.def.secret && badge.def.ruleKind !== 'manual')
    .map(badge => ({ badge, fraction: progressFraction(progress?.get(badge.def.key)) }))
    .sort((a, b) => (b.fraction ?? -1) - (a.fraction ?? -1)).slice(0, 2);
  const completion = badges?.length ? Math.round(100 * earned.length / badges.length) : 0;
  const hiddenDetail = detail?.def.secret && !detail.unlockedOn;

  return (
    <div className="trophy-room" data-trophy-room>
      <section className="trophy-stage" aria-label="Trophy room">
        <h2>Trophy room</h2>
        <div className="trophy-display">
          {featured ? (
            <button type="button" className="trophy-featured" onClick={() => setDetail(featured)}>
              <BadgeCoin badge={featured} spin />
              <span>{featured.unlockedOn ? 'Latest unlock' : 'Locked badge'}</span>
              <strong>{badgeTitle(featured)}</strong>
            </button>
          ) : <Coin icon={Trophy} metal="var(--color-primary)" spin />}
        </div>
        <div className="trophy-stage-copy">
          {badges?.length ? (
            <>
              <div className="trophy-dial">
                <strong>{completion}<small>%</small></strong>
                <span className="trophy-completion-blocks" aria-hidden="true">
                  {Array.from({ length: COMPLETION_SEGMENTS }, (_, index) => (
                    <i key={index} data-filled={completion >= (index + 1) * 100 / COMPLETION_SEGMENTS || undefined} />
                  ))}
                </span>
              </div>
              <p className="trophy-earned"><strong>{earned.length} / {badges.length}</strong><span>Badges earned</span></p>
            </>
          ) : <p className="trophy-meta">{badges ? 'No badges yet' : 'Badges could not be loaded.'}</p>}
        </div>
      </section>

      {objectives.length > 0 && (
        <section className="trophy-objectives" aria-label="Next to unlock">
          <div className="trophy-section-head"><h2><PixelIcon icon={Target} /> Next to unlock</h2></div>
          {objectives.map(({ badge, fraction }) => (
            <div key={badge.def.key} className="trophy-objective" style={{ '--objective-metal': tierStyle(badge.def.tier).ring } as CSSProperties}>
              <button type="button" onClick={() => setDetail(badge)}>
                <span className="trophy-objective-icon"><PixelIcon icon={badge.def.icon} /></span>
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
          <h2>Badge collection</h2>
          <button type="button" className="trophy-link" onClick={() => navigate('/member/achievements')}>View all <ArrowRight size={15} aria-hidden /></button>
        </div>
        {badges && badges.length > 0 && (
          <>
            <div className="trophy-filters" role="group" aria-label="Badge status">
              <button type="button" aria-pressed={active === 'earned'} onClick={() => setFilter('earned')}>Earned <span>{earned.length}</span></button>
              <button type="button" aria-pressed={active === 'locked'} onClick={() => setFilter('locked')}>Locked <span>{locked.length}</span></button>
            </div>
            <ul className="trophy-shelf">
              {visible.slice(0, PREVIEW_COUNT).map(badge => (
                <li key={badge.def.key}>
                  <button type="button" className="trophy-tile" data-earned={!!badge.unlockedOn} style={{ '--tile-metal': badgeMetal(badge) } as CSSProperties} onClick={() => setDetail(badge)}>
                    <BadgeCoin badge={badge} />
                    <strong>{badgeTitle(badge)}</strong>
                    <span>{badge.def.secret && !badge.unlockedOn ? 'Hidden' : tierStyle(badge.def.tier).label}</span>
                  </button>
                </li>
              ))}
            </ul>
            {visible.length === 0 && <p className="trophy-meta">{active === 'earned' ? 'Your earned badges will appear here.' : 'You’ve earned every badge in this collection.'}</p>}
            {visible.length > PREVIEW_COUNT && (
              <button type="button" className="trophy-link" onClick={() => navigate(`/member/achievements?show=${active}`)}>
                See all {visible.length} {active} badges <ArrowRight size={15} aria-hidden />
              </button>
            )}
          </>
        )}
        {badges?.length === 0 && <p className="trophy-meta">Your gym hasn’t published any badges yet.</p>}
      </section>

      {records.length > 0 && (
        <section className="trophy-records" aria-label="Personal records">
          <div className="trophy-section-head">
            <h2>Personal records</h2>
            <button type="button" className="trophy-link" onClick={() => navigate('/member/records/all')}>View all <ArrowRight size={15} aria-hidden /></button>
          </div>
          <dl>
            {records.map(row => (
              <div key={row.id} data-kind={row.kind}>
                <dt>
                  <span className="trophy-record-icon">
                    <PixelIcon icon={row.kind === 'weight' ? ACHIEVEMENT_ICONS.Dumbbell : ACHIEVEMENT_ICONS.Timer} />
                  </span>
                  <span>{row.exerciseName}</span>
                </dt>
                <dd>{recordValue(row.kind, row.value)}</dd>
              </div>
            ))}
          </dl>
        </section>
      )}

      <CenteredDialog open={!!detail} onClose={() => setDetail(null)} className="trophy-pixel-dialog" title={detail ? badgeTitle(detail) : ''}>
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
  const icon = prog.level === 'advanced' ? Sparkles : prog.level === 'intermediate' ? Shield : TrendingUp;
  const requirements = prog.nextLevel ? [
    { label: 'Training days', have: prog.trainingDays, need: prog.nextDays },
    { label: 'Consistent weeks', have: prog.consistentWeeks, need: prog.nextWeeks },
  ] : [];

  return (
    <section className="trophy-level" aria-label="Training level">
      <div className="trophy-level-heading">
        <Coin icon={icon} metal={LEVEL_ACCENT[prog.level]} />
        <div><h2>{levelLabel(prog.level)}</h2><p className="trophy-meta">Training level</p></div>
        <button type="button" className="trophy-link" onClick={() => navigate('/member/achievements')}>Level details <ArrowRight size={15} aria-hidden /></button>
      </div>
      {prog.nextLevel && <p className="trophy-meta">Next level · {levelLabel(prog.nextLevel)}</p>}
      {requirements.map(({ label, have, need }) => need != null && need > 0 && (
        <div className="trophy-level-meter" key={label}>
          <span>{label}</span><span>{have} / {need}</span>
          <progress className="trophy-meter" value={Math.min(have, need)} max={need} aria-label={label} />
        </div>
      ))}
    </section>
  );
}

export default function TrophyRoom({ part }: { part: 'level' | 'shelf' }) {
  const app = useGymApp();
  if (part === 'level') return moduleOn(app, 'progress') ? <TrainingLevel /> : null;
  return <BadgeShelf />;
}
