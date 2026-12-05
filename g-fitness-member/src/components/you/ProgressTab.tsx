import { useEffect, useState, type ComponentType, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowUpRight, Barbell, Camera, Flask, NotePencil, Scales, type IconProps } from '@phosphor-icons/react';
import './progress-lab.css';
import ProgressRail from '../ui/ProgressRail';
import { Skeleton } from '../ui/Skeleton';
import WorkoutProgressTab from '../../pages/progress/tabs/WorkoutProgressTab';
import VisualDashboardTab from '../../pages/progress/tabs/VisualDashboardTab';
import { listMeasurements } from '../../lib/api/progress';
import { myPhotos } from '../../lib/api/photos';
import { getProgression, type Progression } from '../../lib/api/achievements';
import { myStreak, type StreakCard } from '../../lib/api/streak';
import { progressService, type WorkoutLog, type AttendanceRecord } from '../../services/progressService';
import { storedSession } from '../../lib/offlineReads';
import { useGymApp } from '../../hooks/useGymApp';
import { useFeatures } from '../../hooks/useFeatures';
import { isEnabled } from '../../lib/api/planFeatures';
import { moduleOn } from '../../lib/gymApp';
import { addDays, todayKey } from '../../utils/dates';
import { useT } from '../../lib/i18n';

interface Summary {
  /** The latest weight and how it moved against the last reading 30+ days before it; null when none is logged. */
  weight: { kg: number; change: number | null } | null;
  photos: number | null;
  logs: WorkoutLog[] | null;
  visits: AttendanceRecord[] | null;
}

interface Readout { label: string; value: string; unit?: string; note?: string }

const kg = (n: number) => `${Math.round(n * 10) / 10}`;
const signed = (n: number) => `${n > 0 ? '+' : n < 0 ? '−' : '±'}${kg(Math.abs(n))} kg`;

/**
 * You → Progress, the Progress lab (owner, 2026-12-05): a lab report of your own
 * training. A strip of readouts runs like Today's shortcuts, then the streak
 * flask and gauges, your body and photo samples, the little things you can do
 * now, the logbook and the readings chart. Every figure is read; a reading that
 * failed or is empty is left out of the strip, never shown as zero.
 */
export default function ProgressTab() {
  const navigate = useNavigate();
  const t = useT();
  const app = useGymApp();
  const { features } = useFeatures();
  const tracker = isEnabled(features, 'workout_tracker');
  const streaksOn = moduleOn(app, 'streaks');
  const photosOn = moduleOn(app, 'photos');
  const [s, setS] = useState<Summary | null>(null);
  const [prog, setProg] = useState<Progression | null>(null);
  const [streak, setStreak] = useState<StreakCard | null>(null);
  const [progLoading, setProgLoading] = useState(true);
  const [logRequest, setLogRequest] = useState(0);
  // Bumped after a log from memory is saved, so the readouts count it.
  const [reread, setReread] = useState(0);

  useEffect(() => {
    const uid = storedSession()?.user.id;
    if (!uid) return;
    let alive = true;
    void (async () => {
      const [m, p, logs, visits, pr, st] = await Promise.all([
        listMeasurements(uid).catch(() => null), myPhotos().catch(() => undefined),
        progressService.getWorkoutLogs(uid).catch(() => null), progressService.getAttendance(uid).catch(() => null),
        // A missing progression hides its instruments rather than showing zeroes that read as never having trained.
        getProgression().catch(() => null), myStreak().catch(() => null),
      ]);
      const weighed = (m ?? []).filter((r) => r.weight_kg != null);
      const last = weighed[weighed.length - 1];
      const monthBefore = last ? [...weighed].reverse().find((r) => r.measured_on <= addDays(last.measured_on, -30)) : undefined;
      if (!alive) return;
      setS({
        weight: last ? { kg: Number(last.weight_kg), change: monthBefore ? Number(last.weight_kg) - Number(monthBefore.weight_kg) : null } : null,
        photos: p ? p.length : null, logs, visits,
      });
      setProg(pr);
      setStreak(st);
      setProgLoading(false);
    })();
    return () => { alive = false; };
  }, [reread]);

  const today = todayKey();
  const monthStart = `${today.slice(0, 8)}01`;
  const since30 = addDays(today, -29);
  const recent = s?.logs?.filter((l) => l.date >= since30) ?? null;

  const readouts: Readout[] = [
    ...(prog && streaksOn ? [{ label: 'Week streak', value: String(prog.currentWeekStreak), unit: prog.currentWeekStreak === 1 ? 'week' : 'weeks' },
      { label: 'Best streak', value: String(Math.max(prog.bestWeekStreak, prog.currentWeekStreak)), unit: 'weeks' }] : []),
    ...(streak && streaksOn ? [{ label: 'This week', value: `${streak.daysThisWeek}/${streak.target}`, unit: 'days' }] : []),
    ...(prog ? [{ label: 'Training days', value: String(prog.trainingDays), note: `${prog.verifiedDays} checked in` }] : []),
    ...(s?.weight ? [{ label: 'Body weight', value: kg(s.weight.kg), unit: 'kg', note: s.weight.change != null ? `${signed(s.weight.change)} in a month` : undefined }] : []),
    ...(recent ? [{ label: 'Workouts, 30 days', value: String(recent.length) },
      { label: 'Minutes, 30 days', value: String(recent.reduce((n, l) => n + (l.duration ?? 0), 0)), unit: 'min' }] : []),
    ...(s?.visits ? [{ label: 'Visits this month', value: String(s.visits.filter((v) => v.date >= monthStart).length) }] : []),
    ...(prog ? [{ label: 'Weeks with two or more', value: String(prog.consistentWeeks) }] : []),
    ...(photosOn && s?.photos != null ? [{ label: 'Progress photos', value: String(s.photos), note: 'Private' }] : []),
  ];

  const pads: { key: string; on: boolean; icon: ComponentType<IconProps>; title: string; detail: string; run: () => void }[] = [
    { key: 'reading', on: true, icon: Scales, title: t('Log a reading'), detail: t('Weight and measurements'), run: () => navigate('/member/body?log=1') },
    { key: 'photo', on: photosOn, icon: Camera, title: t('Add a progress photo'), detail: t('Private, yours to compare'), run: () => navigate('/member/progress-photos') },
    { key: 'start', on: true, icon: Barbell, title: t('Start a workout'), detail: t('Run one of your routines'), run: () => navigate('/member/track') },
    { key: 'memory', on: tracker, icon: NotePencil, title: t('Log from memory'), detail: t('A run, a class, a swim'), run: () => setLogRequest((n) => n + 1) },
  ];
  const shownPads = pads.filter((p) => p.on);

  return (
    <div className="plab" data-you-progress>
      <section className="plab-hero" data-plab="hero" aria-labelledby="plab-title">
        <span className="plab-hero-grid" aria-hidden="true" />
        <span className="plab-hero-icon" aria-hidden="true"><Flask size={22} weight="duotone" /></span>
        <p className="plab-hero-kicker">{t('Progress lab')}</p>
        <h2 id="plab-title">{t('Your lab report.')}</h2>
        <p className="plab-hero-lede">{t('Every reading here comes from your check-ins, workouts and weigh-ins.')}</p>
      </section>

      {readouts.length > 0 && <Ticker items={readouts} label={t('Your readings')} />}

      {progLoading ? <Skeleton className="h-40 w-full" /> : prog && <ProgressRail prog={prog} streak={streak} streaksOn={streaksOn} />}

      <section data-plab="samples" aria-labelledby="plab-samples-h">
        <h3 className="plab-head" id="plab-samples-h">{t('Samples')}</h3>
        <div className="plab-samples" data-single={!photosOn || undefined}>
          <button type="button" className="plab-sample" onClick={() => navigate('/member/body')}>
            <span className="plab-tile-icon" aria-hidden="true"><Scales size={22} weight="fill" /></span>
            <span className="plab-tile-label">{t('Body')}</span>
            <small>{s?.weight ? (s.weight.change != null ? `${signed(s.weight.change)} ${t('in a month')}` : t('Latest reading')) : t('Weight and measurements')}</small>
            {s?.weight ? <b>{kg(s.weight.kg)}<small> kg</small></b> : <b className="plab-sample-empty">{t('No reading')}</b>}
            <ArrowUpRight className="plab-go" size={16} aria-hidden="true" />
          </button>
          {photosOn && (
            <button type="button" className="plab-sample" onClick={() => navigate('/member/progress-photos')}>
              <span className="plab-tile-icon" aria-hidden="true"><Camera size={22} weight="fill" /></span>
              <span className="plab-tile-label">{t('Photos')}</span>
              <small>{t('Private, yours to compare')}</small>
              {s?.photos ? <b>{s.photos}<small> {s.photos === 1 ? t('photo') : t('photos')}</small></b> : <b className="plab-sample-empty">{t('None yet')}</b>}
              <ArrowUpRight className="plab-go" size={16} aria-hidden="true" />
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="plab-now-h">
        <h3 className="plab-head" id="plab-now-h">{t('Little things you can do now')}</h3>
        <div className="plab-pads" data-plab="pads">
          {shownPads.map(({ key, icon: Icon, title, detail, run }) => (
            <button key={key} type="button" className="plab-pad" data-pad={key} onClick={run}>
              <span className="plab-pad-dial" aria-hidden="true"><Icon size={22} weight="fill" /></span>
              <strong>{title}</strong>
              <span>{detail}</span>
              <ArrowUpRight className="plab-go" size={16} aria-hidden="true" />
            </button>
          ))}
        </div>
      </section>

      <section className="plab-card plab-log" data-plab="log" aria-label={t('Logbook')}>
        <header className="plab-band"><h3>{t('Logbook')}</h3></header>
        <WorkoutProgressTab actions={false} logRequest={logRequest} onLogged={() => setReread((n) => n + 1)} />
      </section>

      <section className="plab-card plab-graph" data-plab="readings" aria-label={t('Readings')}>
        <header className="plab-band"><h3>{t('Readings')}</h3></header>
        <VisualDashboardTab />
      </section>
    </div>
  );
}

/**
 * The readouts run past like Today's shortcuts. CSS only: the list is drawn twice
 * and slides half its width forever; the copy is hidden from readers. A touch,
 * hover or focus stops it, and reduced motion leaves one still row you can swipe.
 */
function Ticker({ items, label }: { items: Readout[]; label: string }) {
  const row = (copy: boolean) => (
    <ul className="plab-ticker-row" aria-label={copy ? undefined : label} aria-hidden={copy || undefined}>
      {items.map((r) => (
        <li key={r.label}>
          <span className="plab-tag"><span className="plab-led" aria-hidden="true" />{r.label}</span>
          <b>{r.value}{r.unit && <small> {r.unit}</small>}</b>
          {r.note && <span className="plab-small">{r.note}</span>}
        </li>
      ))}
    </ul>
  );
  return (
    <div className="plab-ticker" data-plab="ticker" style={{ '--plab-run': `${Math.max(24, items.length * 5)}s` } as CSSProperties}>
      <div className="plab-ticker-track">{row(false)}{row(true)}</div>
    </div>
  );
}
