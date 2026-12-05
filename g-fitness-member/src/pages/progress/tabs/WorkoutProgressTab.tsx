import { Field, TextInput, TextArea } from '../../../components/ui/Field';
import StepFlow, { BigNumberInput, ChoiceTile, type FlowStep } from '../../../components/ui/StepFlow';
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, Plus } from '@phosphor-icons/react';
import { NocButton, SectionHead, SeeAll } from '../../../components/ui/noc';
import WorkoutLogRow from '../../../components/ui/WorkoutLogRow';
import DayWorkoutsSheet from '../../../components/ui/DayWorkoutsSheet';
import { useMemberId } from '../hooks/useMemberId';
import { Skeleton } from '../../../components/ui/Skeleton';
import { toast } from '../../../components/ui/Toast';
import { errorMessage } from '../../../utils/errorMessage';
import { progressService, type WorkoutLog } from '../../../services/progressService';
import { getGymSettings } from '../../../lib/api/settings';
import { addDays, todayKey } from '../../../utils/dates';
import FeatureLock from '../../../components/ui/FeatureLock';

/**
 * The member's own workout log, from `workout_logs` (migration 0020).
 *
 * The old version tracked calories burned and a "personal record" flag. Both
 * were removed because the numbers in the old fixture were simply typed in:
 * calories need body mass and heart rate, which this schema still does not
 * model and will not guess.
 *
 * Per-exercise weight is a different story now. 0050 added `workout_sets`, so
 * "Track a workout" below records exercise, sets, reps and load, and a session
 * logged there appears in this list like any other. This screen stays the quick
 * version — "Cardio, 30 minutes" — because that is all most sessions need and
 * it is the one every tier can use.
 *
 * Activity choices come from the same `gym_settings.activity_options` list the
 * front desk tags check-ins with, so a member's log and the gym's attendance
 * records describe workouts in the same vocabulary.
 */

/**
 * The workout log is the `workout_tracker` entitlement (0049), and this tab is
 * where a member reads it back. It was the one surface of that feature with no
 * gate on it: the tracker itself and its Add button were both locked, so a Free
 * Plan member was told "Workout tracker - not on this plan" on their membership
 * card and then shown the tracker's own history tab anyway.
 *
 * Locked and explained rather than removed from the tab strip - a tab that
 * vanishes teaches nobody that the paid plan has more in it.
 */
/** `actions={false}` hides the two buttons under the list when the screen offers them elsewhere;
 *  a new `logRequest` number opens the log-from-memory steps (the Progress lab's pads).
 *  `hud` dresses those steps in the lab's frames; `onLogged` lets the lab reread its numbers after a save. */
interface Props { actions?: boolean; logRequest?: number; hud?: boolean; onLogged?: () => void }

export default function WorkoutProgressTab({ actions = true, logRequest = 0, hud = false, onLogged }: Props) {
  return (
    <FeatureLock feature="workout_tracker">
      <WorkoutProgress actions={actions} logRequest={logRequest} hud={hud} onLogged={onLogged} />
    </FeatureLock>
  );
}

function WorkoutProgress({ actions, logRequest, hud, onLogged }: Required<Omit<Props, 'onLogged'>> & Pick<Props, 'onLogged'>) {
  const memberId = useMemberId();
  const navigate = useNavigate();
  const [logs, setLogs] = useState<WorkoutLog[]>([]);
  const [options, setOptions] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [saving, setSaving] = useState(false);
  // A log from memory is often yesterday's run: the day is asked, today unless changed (2026-12-05).
  const [form, setForm] = useState({ type: '', duration: '', notes: '', date: todayKey() });
  const [otherDay, setOtherDay] = useState(false);
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [seenRequest, setSeenRequest] = useState(logRequest);
  if (logRequest !== seenRequest) { setSeenRequest(logRequest); if (logRequest > 0) setShowForm(true); }

  const load = async () => {
    setLoading(true);
    try {
      const [rows, settings] = await Promise.all([
        progressService.getWorkoutLogs(memberId),
        getGymSettings().catch(() => null),
      ]);
      setLogs(rows);
      const opts = settings?.activity_options ?? [];
      setOptions(opts);
      setForm((f) => ({ ...f, type: f.type || opts[0] || '' }));
    } catch (err) {
      toast.error(errorMessage(err, 'Could not load your workouts'));
    } finally {
      setLoading(false);
    }
  };

  // Refetches when the member id resolves; `load` is rebuilt each render and is
  // deliberately not a dependency. The IIFE is what the set-state-in-effect rule
  // needs — it follows a directly called function into its setState.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void (async () => { await load(); })(); }, [memberId]);

  const save = async () => {
    if (!form.type.trim()) return toast.error('Pick what you did');
    setSaving(true);
    try {
      await progressService.addWorkoutLog(memberId, {
        type: form.type,
        date: form.date,
        duration: form.duration.trim() === '' ? null : Number(form.duration),
        notes: form.notes.trim() || undefined,
      });
      toast.success('Workout logged');
      setShowForm(false);
      setForm({ type: options[0] ?? '', duration: '', notes: '', date: todayKey() });
      setOtherDay(false);
      await load();
      onLogged?.();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save that workout'));
    } finally {
      setSaving(false);
    }
  };

  // "What did you do" is the one required answer: a log with no activity says
  // nothing. The day defaults to today; minutes and notes can both be skipped.
  const today = todayKey();
  const yesterday = addDays(today, -1);
  const steps: FlowStep[] = [
    {
      id: 'type',
      title: 'What did you do?',
      hint: 'These are the same activities the front desk tags check-ins with.',
      valid: form.type.trim() !== '',
      render: options.length > 0 ? (
        <div className="space-y-2">
          {options.map((o) => (
            <ChoiceTile key={o} label={o} selected={form.type === o} onClick={() => setForm({ ...form, type: o })} />
          ))}
        </div>
      ) : (
        <Field label="Activity">
          <TextInput value={form.type} onChange={(e) => setForm({ ...form, type: e.target.value })}
            placeholder="e.g. Strength" />
        </Field>
      ),
    },
    {
      id: 'day',
      title: 'When was it?',
      hint: 'Today, unless you are catching up on one you did earlier.',
      valid: form.date !== '' && form.date <= today,
      render: (
        <div className="space-y-2">
          <ChoiceTile label="Today" selected={!otherDay && form.date === today} onClick={() => { setOtherDay(false); setForm({ ...form, date: today }); }} />
          <ChoiceTile label="Yesterday" selected={!otherDay && form.date === yesterday} onClick={() => { setOtherDay(false); setForm({ ...form, date: yesterday }); }} />
          <ChoiceTile label="Another day" selected={otherDay} onClick={() => { setOtherDay(true); setForm({ ...form, date: addDays(today, -2) }); }} />
          {otherDay && (
            <Field label="Day">
              <TextInput type="date" value={form.date} max={today} onChange={(e) => setForm({ ...form, date: e.target.value })} />
            </Field>
          )}
        </div>
      ),
    },
    {
      id: 'duration',
      title: 'How long?',
      hint: 'Roughly is fine. Skip if you did not keep track.',
      answered: form.duration.trim() !== '',
      render: (
        <BigNumberInput
          value={form.duration}
          onChange={(v) => setForm({ ...form, duration: v })}
          unit="min"
          step={5}
          // Most people train for roughly the same length each time, so their
          // own last session is a better starting point than zero.
          seed={logs.find((l) => l.duration != null)?.duration ?? null}
          seedLabel={
            logs.find((l) => l.duration != null)
              ? `Last session ${logs.find((l) => l.duration != null)!.duration} min`
              : undefined
          }
        />
      ),
    },
    {
      id: 'notes',
      title: 'How did it go?',
      hint: 'A line for your future self: what felt heavy, what to try next time.',
      answered: form.notes.trim() !== '',
      render: (
        <Field label="Notes">
          <TextArea rows={4} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })}
            placeholder="Optional" />
        </Field>
      ),
    },
  ];

  if (loading) return <div className="space-y-3"><Skeleton className="h-24" /><Skeleton className="h-24" /></div>;

  // The five most recent are a preview; the rest are on Workout history — a
  // list never expands in place (the user's rule, 2026-09-19).
  const RECENT = 5;
  const shown = logs.slice(0, RECENT);

  return (
    <section className="flex flex-col" style={{ gap: 14 }}>
      <StepFlow
        open={showForm}
        title="Log an activity"
        look={hud ? 'hud' : undefined}
        steps={steps}
        submitLabel="Save"
        saving={saving}
        onClose={() => setShowForm(false)}
        onSubmit={save}
      />

      <SectionHead title="Recent workouts" meta={logs.length > 0 ? `${logs.length} in all` : undefined} />

      {logs.length === 0 ? (
        <p style={{ fontSize: 13, lineHeight: 1.55, color: 'var(--color-text-muted)' }}>
          Nothing yet. Start one of your routines and every set you tick is kept here, day by day.
        </p>
      ) : (
        <div className="noc-rows">
          {shown.map((l, i) => (
            <WorkoutLogRow key={l.id} l={l} last={i === shown.length - 1} onOpen={() => setOpenDay(l.date)} />
          ))}
        </div>
      )}

      {logs.length > RECENT && (
        <SeeAll label="See all workouts" count={logs.length} onClick={() => navigate('/member/workout-history')} />
      )}

      {/* ONE way in: the guided workout. The quick after-the-fact log stays,
          as the line under it, for a session that was not a routine. */}
      {actions && <div className="flex flex-col" style={{ gap: 10, marginTop: 4 }}>
        <NocButton variant="action" icon={<Barbell size={16} weight="fill" />} onClick={() => navigate('/member/track')}>
          Start a workout
        </NocButton>
        <button onClick={() => setShowForm(true)} className="self-center inline-flex items-center"
          style={{ gap: 6, fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
          <Plus size={13} /> Log an activity from memory: a run, a class, a swim
        </button>
      </div>}

      <DayWorkoutsSheet memberId={memberId} day={openDay} onClose={() => setOpenDay(null)} />
    </section>
  );
}

