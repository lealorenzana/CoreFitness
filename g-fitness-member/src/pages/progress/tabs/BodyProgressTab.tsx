import BodyMap, { type BodyMapData, type BodyRegionKey } from '../../../components/ui/BodyMap';
import DateField from '../../../components/ui/DateField';
import { Field, TextInput } from '../../../components/ui/Field';
import StepFlow, { BigNumberInput, ChoiceTile, type FlowStep } from '../../../components/ui/StepFlow';
import { addDays, todayKey } from '../../../utils/dates';
import { useEffect, useState, useRef } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { FIELDS } from '../bodyFields';
import { ClockCounterClockwise, Plus, Ruler, Scales } from '@phosphor-icons/react';
import { RecordRow, RecordSection } from '../../../components/account/record';
import '../../settings-widgets.css';
import '../../../components/layout/more-bento.css';
import '../body-record.css';
import '../body-reading-form.css';
import '../body-measurement-widget.css';
import { useMemberId } from '../hooks/useMemberId';
import { Skeleton } from '../../../components/ui/Skeleton';
import { toast } from '../../../components/ui/Toast';
import { errorMessage } from '../../../utils/errorMessage';
import {
  progressService, getTrainingFocus, setTrainingFocus,
  calcBmi, bmiLabel, bmiColor, type BodyProgressEntry,
} from '../../../services/progressService';
import {
  FOCUS_LABEL, FOCUS_BLURB, type TrainingFocus,
} from '../../../utils/trainingFocus';
import { readCache, writeCache } from '../../../lib/pageCache';
import { addToReading, deleteMeasurement } from '../../../lib/api/progress';

/**
 * Body measurements, from `body_measurements` (migration 0020).
 *
 * Every field is optional. A member who only ever weighs themselves gets a
 * weight chart and blank measurements — not zeroes, which would read as "0 cm"
 * and drag any trend line to the floor.
 */


type FieldKey = typeof FIELDS[number]['key'];

/**
 * Which step of the logging flow each muscle group sends you to.
 *
 * Grouped by where the tape goes, not by anatomy: neck and shoulders are one
 * reach, the two arm sites another, torso another, legs another. The map only
 * ever opens a step that contains the site behind the muscle you tapped.
 */


/** Blank means "not measured" and must reach the database as NULL — `Number('')`
 *  is 0, which would store a real and alarming zero. */
function num(v: string): number | null {
  return v.trim() === '' ? null : Number(v);
}

/** Change between two readings, or null when either is missing. */
function delta(current: number | null, previous: number | null): number | null {
  if (current == null || previous == null) return null;
  return Number((current - previous).toFixed(1));
}

/**
 * The last two readings that actually exist for one measurement.
 *
 * Not `entries[len-1]` and `entries[len-2]`: every field is independently
 * optional, so a member who logged only their weight yesterday would blank out
 * a chest reading they took last week and lose the comparison. Walks back over
 * the nulls instead.
 */
type MeasuredKey = 'neck' | 'shoulders' | 'chest' | 'arms' | 'forearms'
  | 'waist' | 'hips' | 'legs' | 'calves';

function lastTwo(
  entries: BodyProgressEntry[], key: MeasuredKey
): { latest: number | null; previous: number | null } {
  const seen: number[] = [];
  for (let i = entries.length - 1; i >= 0 && seen.length < 2; i--) {
    const v = entries[i][key];
    if (v != null) seen.push(v);
  }
  return { latest: seen[0] ?? null, previous: seen[1] ?? null };
}

/** Progress is a bottom-nav tab and this is the tab it opens on. */
const CACHE_KEY = 'member:progress:body';

export default function BodyProgressTab({ openLogOnMount = false, editId = null }: { openLogOnMount?: boolean; editId?: string | null } = {}) {
  const navigate = useNavigate();
  // The section picker (owner, 2026-12-06), as on Profile: one section at a time, kept in the address.
  const [params, setParams] = useSearchParams();
  const SECTIONS = [['numbers', 'Your numbers'], ['measurements', 'Measurements'], ['history', 'History']] as const;
  const section = SECTIONS.some(([id]) => id === params.get('section')) ? params.get('section')! : 'numbers';
  const pick = (id: string) => setParams((old) => { const n = new URLSearchParams(old); n.set('section', id); return n; }, { replace: true });
  const memberId = useMemberId();
  const cached = readCache<BodyProgressEntry[]>(CACHE_KEY);
  const [entries, setEntries] = useState<BodyProgressEntry[]>(cached ?? []);
  const [loading, setLoading] = useState(cached === undefined);
  const [showForm, setShowForm] = useState(openLogOnMount);
  /**
   * Which step the flow opens on.
   *
   * The button above the card starts at the beginning; a tap on the body map
   * starts at the part that was tapped. Both regions of a step share it — chest
   * and arms are one screen, so either sends you to `upper`.
   */
  const [activeKeys, setActiveKeys] = useState<FieldKey[] | null>(null);
  const [startStep, setStartStep] = useState<string | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  /** Bulk / cut / maintain (0044). Null until the member says. */
  const [focus, setFocus] = useState<TrainingFocus | null>(null);
  const blankForm = (): Record<FieldKey, string> =>
    Object.fromEntries(FIELDS.map((f) => [f.key, ''])) as Record<FieldKey, string>;
  const [form, setForm] = useState<Record<FieldKey, string>>(blankForm);
  // The day it was measured (2026-12-05): today unless changed on the last step.
  const [day, setDay] = useState(todayKey());
  const [otherDay, setOtherDay] = useState(false);
  /** The History row waiting on "Delete it?" (asked in place, never a popup). */
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);

  const load = async (quiet = false) => {
    if (!quiet) setLoading(true);
    try {
      // Independent of the measurements: a focus that fails to load must not
      // blank the readings, and readings that fail must not lose the focus.
      getTrainingFocus(memberId).then(setFocus).catch(() => undefined);
      setEntries(writeCache(CACHE_KEY, await progressService.getBodyProgress(memberId)));
    } catch (err) {
      if (!quiet) toast.error(errorMessage(err, 'Could not load your measurements'));
    } finally {
      if (!quiet) setLoading(false);
    }
  };

  const revisit = useRef(cached !== undefined);
  // Refetches when the member id resolves. `load` is rebuilt every render and is
  // deliberately not a dependency. (The suppression used to sit *inside* the
  // effect body as a block comment, where `disable-next-line` pointed at the
  // line below and silenced nothing — it has been warning ever since.)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(revisit.current); }, [memberId]);

  const save = async () => {
    if (FIELDS.every((f) => form[f.key].trim() === '')) {
      return toast.error('Fill in at least one measurement');
    }
    setSaving(true);
    try {
      const columns = { weight: 'weight_kg', height: 'height_cm', bodyFatPct: 'body_fat_pct', chest: 'chest_cm', waist: 'waist_cm', arms: 'arms_cm', legs: 'thighs_cm', neck: 'neck_cm', shoulders: 'shoulders_cm', forearms: 'forearm_cm', hips: 'hips_cm', calves: 'calf_cm' } as const;
      const values = Object.fromEntries(FIELDS.filter(f => form[f.key].trim() !== '' && (!activeKeys || activeKeys.includes(f.key))).map(f => [columns[f.key], num(form[f.key])]));
      const saved = await addToReading(memberId, day, values);
      if (saved.queued) toast.info('Saved on this phone. It goes when you are back online.');
      else toast.success('Measurement saved');
      setShowForm(false);
      setForm(blankForm());
      setDay(todayKey());
      setOtherDay(false);
      setEditing(false);
      if (editId && editedFromLink) { navigate(-1); return; }
      await load();
    } catch (err) {
      toast.error(errorMessage(err, 'Could not save that measurement'));
    } finally {
      setSaving(false);
    }
  };

  // One question per screen. Every measurement is optional, so no step declares
  // `valid` — each can be skipped, and the save itself is what enforces "at
  // least one". Pairs share a step where they're naturally measured together.
  const set = (key: FieldKey) => (v: string) => setForm((f) => ({ ...f, [key]: v }));
  const filled = (...keys: FieldKey[]) => keys.some((k) => form[k].trim() !== '');

  // The member's own last reading, offered as a starting point — never filled
  // in for them. Most measurements barely move week to week, so typing a whole
  // number from scratch each time is the wrong default.
  const last = entries.length ? entries[entries.length - 1] : null;
  const seedOf = (key: FieldKey) => (last ? last[key] : null);
  const seedText = (key: FieldKey, unit: string) => {
    const v = seedOf(key);
    return v == null ? undefined : `Last logged ${v} ${unit}`;
  };
  /** The tape sites show the last reading as their placeholder: a hint, never a value. */
  const lastPh = (key: FieldKey) => (seedOf(key) == null ? undefined : `Last ${seedOf(key)}`);
  const today = todayKey();
  const yesterday = addDays(today, -1);
  const filledFields = FIELDS.filter((f) => form[f.key].trim() !== '');
  // The day's reading is one row (an upsert on member and day), so saving on a day that has one replaces it, blanks and all.
  const dayTaken = entries.some((e) => e.date === day);
  const dayWords = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

  // Live BMI (owner, 2026-12-06): what the numbers on screen make, falling back to the last logged weight or height.
  const lastLogged = (key: 'weight' | 'height') => { for (let i = entries.length - 1; i >= 0; i--) { const v = entries[i][key]; if (v != null) return v; } return null; };
  const bmiPreview = (() => {
    const w = num(form.weight) ?? lastLogged('weight'), h = num(form.height) ?? lastLogged('height');
    const v = w && h ? calcBmi(w, h) : null;
    return (
      <p className="flow-bmi" aria-live="polite">
        {v != null ? <>BMI <b>{v}</b> · <span style={{ color: bmiColor(v) }}>{bmiLabel(v)}</span></> : 'Add your weight and height to see your BMI.'}
      </p>
    );
  })();

  const steps: FlowStep[] = [
    {
      id: 'weight',
      title: 'What do you weigh?',
      hint: 'Skip any step you did not measure. A blank is stored as "not measured", never as zero.',
      answered: filled('weight'),
      render: <><BigNumberInput value={form.weight} onChange={set('weight')} unit="kg" step={0.5}
        seed={seedOf('weight')} seedLabel={seedText('weight', 'kg')} autoFocus />{bmiPreview}</>,
    },
    {
      id: 'height',
      title: 'How tall are you?',
      hint: 'Only needed once. It is what turns your weight into a BMI.',
      answered: filled('height'),
      render: <><BigNumberInput value={form.height} onChange={set('height')} unit="cm"
        seed={seedOf('height')} seedLabel={seedText('height', 'cm')} />{bmiPreview}</>,
    },
    {
      id: 'bodyfat',
      title: 'Body fat?',
      hint: 'If a caliper or smart scale gave you a number. Otherwise skip it.',
      answered: filled('bodyFatPct'),
      render: <BigNumberInput value={form.bodyFatPct} onChange={set('bodyFatPct')} unit="%" step={0.5}
        seed={seedOf('bodyFatPct')} seedLabel={seedText('bodyFatPct', '%')} />,
    },
    {
      id: 'upperbody',
      title: 'Neck and shoulders',
      hint: 'Neck below the Adam’s apple, shoulders at their widest with arms relaxed.',
      answered: filled('neck', 'shoulders'),
      render: (
        <div className="space-y-3">
          <Field label="Neck (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('neck')} value={form.neck} onChange={(e) => set('neck')(e.target.value)} /></Field>
          <Field label="Shoulders (cm)" hint="The one site that is awkward alone. Skip it if nobody can help.">
            <TextInput type="number" inputMode="decimal" placeholder={lastPh('shoulders')} value={form.shoulders} onChange={(e) => set('shoulders')(e.target.value)} />
          </Field>
        </div>
      ),
    },
    {
      id: 'arms',
      title: 'Arms',
      hint: 'One reading around the upper arm covers biceps and triceps. There is no separate number for each.',
      answered: filled('arms', 'forearms'),
      render: (
        <div className="space-y-3">
          <Field label="Upper arms (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('arms')} value={form.arms} onChange={(e) => set('arms')(e.target.value)} /></Field>
          <Field label="Forearms (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('forearms')} value={form.forearms} onChange={(e) => set('forearms')(e.target.value)} /></Field>
        </div>
      ),
    },
    {
      id: 'torso',
      title: 'Torso',
      hint: 'Chest at the nipple line, waist at the navel, hips at their widest.',
      answered: filled('chest', 'waist', 'hips'),
      render: (
        <div className="space-y-3">
          <Field label="Chest (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('chest')} value={form.chest} onChange={(e) => set('chest')(e.target.value)} /></Field>
          <Field label="Waist (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('waist')} value={form.waist} onChange={(e) => set('waist')(e.target.value)} /></Field>
          <Field label="Hips (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('hips')} value={form.hips} onChange={(e) => set('hips')(e.target.value)} /></Field>
        </div>
      ),
    },
    {
      id: 'legs',
      title: 'Legs',
      hint: 'Thigh and calf at their widest points, standing.',
      answered: filled('legs', 'calves'),
      render: (
        <div className="space-y-3">
          <Field label="Thighs (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('legs')} value={form.legs} onChange={(e) => set('legs')(e.target.value)} /></Field>
          <Field label="Calves (cm)"><TextInput type="number" inputMode="decimal" placeholder={lastPh('calves')} value={form.calves} onChange={(e) => set('calves')(e.target.value)} /></Field>
        </div>
      ),
    },
    {
      id: 'check',
      title: 'Check your reading',
      hint: 'The day you measured, and every number you are about to save.',
      valid: filledFields.length > 0 && day !== '' && day <= today,
      render: (
        <div className="space-y-2">
          <ChoiceTile label="Today" selected={!otherDay && day === today} onClick={() => { setOtherDay(false); setDay(today); }} />
          <ChoiceTile label="Yesterday" selected={!otherDay && day === yesterday} onClick={() => { setOtherDay(false); setDay(yesterday); }} />
          <ChoiceTile label="Another day" selected={otherDay} onClick={() => { setOtherDay(true); setDay(addDays(today, -2)); }} />
          {otherDay && (
            <Field label="Day measured">
              <DateField value={day} onChange={setDay} mode="history" max={today} label="Day measured" />
            </Field>
          )}
          {dayTaken && day !== '' && (
            <p role="note" className="flow-warn">
              You already have a reading on {dayWords(day)}. Only the values entered here will change; your other measurements are kept.
            </p>
          )}
          {filledFields.length === 0 ? (
            <p className="flow-warn">Nothing to save yet. Go back and fill in at least one measurement.</p>
          ) : (
            <dl className="flow-review" aria-label="What you are saving">
              {filledFields.map((f) => (
                <div key={f.key}><dt>{f.label}</dt><dd>{form[f.key]} {f.unit}</dd></div>
              ))}
            </dl>
          )}
        </div>
      ),
    },
  ];

  // `?edit=<id>` (owner, 2026-12-06): Edit on See all readings opens this form, and closing it goes back there.
  // Set during render, not in an effect: the form opens on the same render the readings arrive.
  const [editedFromLink, setEditedFromLink] = useState(false);
  const linked = !editedFromLink && editId && !loading ? entries.find((x) => x.id === editId) : undefined;
  if (linked) {
    setEditedFromLink(true);
    setForm(Object.fromEntries(FIELDS.map((f) => [f.key, linked[f.key] == null ? '' : String(linked[f.key])])) as Record<FieldKey, string>);
    setDay(linked.date);
    setOtherDay(linked.date !== todayKey() && linked.date !== addDays(todayKey(), -1));
    setEditing(true);
    const keys = FIELDS.filter(f => linked[f.key] != null).map(f => f.key);
    setActiveKeys(keys);
    setStartStep(keys.length ? `field-${keys[0]}` : undefined);
    setShowForm(true);
  }

  if (loading) return <div className="space-y-3"><Skeleton className="h-40" /><Skeleton className="h-16" /><Skeleton className="h-16" /></div>;

  const latest = last;
  const latestBmi = latest ? calcBmi(latest.weight, latest.height) : null;

  // The whole-body numbers walk back over blanks, like the tape sites: a
  // reading with only a chest measurement must not hide last week's weight.
  const lastOf = (key: 'weight' | 'height' | 'bodyFatPct') => {
    const seen: { value: number; date: string }[] = [];
    for (let i = entries.length - 1; i >= 0 && seen.length < 2; i--) {
      const v = entries[i][key];
      if (v != null) seen.push({ value: v, date: entries[i].date });
    }
    return { latest: seen[0] ?? null, previous: seen[1] ?? null };
  };
  const weight = lastOf('weight');
  const height = lastOf('height');
  const fat = lastOf('bodyFatPct');
  const weightChange = weight.latest && weight.previous
    ? delta(weight.latest.value, weight.previous.value) : null;
  const bmi = weight.latest && height.latest ? calcBmi(weight.latest.value, height.latest.value) : latestBmi;

  const daysSince = latest
    ? Math.max(0, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(`${latest.date}T00:00:00`).getTime()) / 86_400_000))
    : null;

  // The figure's sites. Weight, height and body fat have no place on a body —
  // they are whole-body numbers, and the summary above carries them.
  const mapData: BodyMapData = {
    neck: lastTwo(entries, 'neck'),
    shoulders: lastTwo(entries, 'shoulders'),
    chest: lastTwo(entries, 'chest'),
    arms: lastTwo(entries, 'arms'),
    forearms: lastTwo(entries, 'forearms'),
    core: lastTwo(entries, 'waist'),
    hips: lastTwo(entries, 'hips'),
    thighs: lastTwo(entries, 'legs'),
    calves: lastTwo(entries, 'calves'),
  };
  const measuredSites = Object.values(mapData).filter((v) => v.latest != null).length;

  const openLog = (step?: string) => {
    const field = step === 'bodyfat' ? 'bodyFatPct' : FIELDS.find(f => f.key === step)?.key;
    setActiveKeys(field ? [field] : null);
    setForm(blankForm());
    setStartStep(field ? `field-${field}` : undefined);
    setShowForm(true);
  };
  // Edit (owner, 2026-12-06): the form opens filled with that day's numbers; saving replaces the day's one row.
  const editReading = (e: BodyProgressEntry) => {
    setForm(Object.fromEntries(FIELDS.map((f) => [f.key, e[f.key] == null ? '' : String(e[f.key])])) as Record<FieldKey, string>);
    setDay(e.date);
    setOtherDay(e.date !== todayKey() && e.date !== addDays(todayKey(), -1));
    setEditing(true);
    const keys = FIELDS.filter(f => e[f.key] != null).map(f => f.key);
    setActiveKeys(keys);
    setStartStep(keys.length ? `field-${keys[0]}` : undefined);
    setShowForm(true);
  };
  const closeForm = () => {
    if (editId && editedFromLink) { navigate(-1); return; }
    setShowForm(false);
    // An edit's numbers are that day's, not a draft of a new reading.
    if (editing) { setForm(blankForm()); setDay(todayKey()); setOtherDay(false); setEditing(false); }
  };
  const removeReading = async (id: string) => {
    try {
      await deleteMeasurement(id);
      setConfirmDel(null);
      toast.success('Reading deleted');
      await load(true);
    } catch (err) {
      toast.error(errorMessage(err, 'Could not delete that reading'));
    }
  };

  const measuredOn = latest ? new Date(`${latest.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : null;
  const history = [...entries].reverse().slice(0, 5);

  // Settings layout (owner, 2026-12-06): widgets on top, then the record list. Nothing the old page had is dropped.
  return (
    <>
      <StepFlow
        open={showForm}
        title={editing ? 'Edit a reading' : 'Log a reading'}
        steps={[
          ...FIELDS.filter(f => !activeKeys || activeKeys.includes(f.key)).map(f => ({
            id: `field-${f.key}`, title: f.label, hint: `Enter your ${f.label.toLowerCase()} in ${f.unit}. Your other measurements will stay as they are.`,
            answered: filled(f.key),
            render: <div className="body-reading-input"><BigNumberInput value={form[f.key]} onChange={set(f.key)} unit={f.unit} step={f.unit === 'kg' || f.unit === '%' ? 0.5 : 1} seed={seedOf(f.key)} seedLabel={seedText(f.key, f.unit)} />{(f.key === 'weight' || f.key === 'height') && bmiPreview}</div>,
          })),
          steps[steps.length - 1],
        ]}
        submitLabel="Save reading"
        saving={saving}
        initialStepId={startStep}
        onClose={closeForm}
        onSubmit={save}
      />

      <div className="settings-widgets body-widgets">
        <button type="button" className="mb-inbox settings-notifications" data-body-weight onClick={() => openLog(undefined)}>
          <span className="settings-notification-heading">
            <Scales size={16} aria-hidden />{measuredOn ? `Latest · ${measuredOn}` : 'No readings yet'}
            <Plus size={16} aria-hidden />
          </span>
          <span className="settings-notification-summary">
            <strong>{weight.latest ? weight.latest.value : '0'}<span> kg</span></strong>
            <span className="settings-notification-caption">
              <span>{weightChange == null ? (weight.latest ? 'Your weight' : 'Log your weight to start')
                : weightChange === 0 ? 'No change since last' : `${weightChange > 0 ? '+' : '−'}${Math.abs(weightChange)} kg since last`}
                {latest && weight.latest && weight.latest.date !== latest.date
                  ? ` · on ${new Date(`${weight.latest.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}` : ''}</span>
              <span className="settings-meter" aria-hidden="true">
                {[...entries].slice(-5).map((e) => <i key={e.id} data-on={e.weight != null} />)}
              </span>
            </span>
          </span>
          <span className="settings-push-status" data-state="on">
            <ClockCounterClockwise size={15} aria-hidden />
            <span>{daysSince == null ? 'Not measured yet' : daysSince === 0 ? 'Measured today' : `Last measured ${daysSince} ${daysSince === 1 ? 'day' : 'days'} ago`}</span>
            <strong>Log a reading</strong>
          </span>
        </button>

        <button type="button" className="body-measurement-summary" onClick={() => pick('measurements')}>
          <span className="body-measurement-top">
            <span><Ruler size={17} aria-hidden />Measurements</span>
            <strong>{measuredSites}<small> / 9</small></strong>
          </span>
          <span className="body-measurement-bottom">
            <span className="body-measurement-progress" aria-hidden="true">
              {Object.values(mapData).map((v, i) => <i key={i} data-measured={v.latest != null} />)}
            </span>
            <span>View measurements <span aria-hidden>↗</span></span>
          </span>
        </button>
      </div>

      {daysSince != null && daysSince >= 14 && (
        <p className="body-nudge">Every two weeks is enough to see real change.</p>
      )}

      <article className="pr-document settings-record body-record" aria-label="Body">
        <nav className="pr-section-picker" aria-label="Body sections">
          {SECTIONS.filter(([id]) => id !== 'history' || entries.length > 0).map(([id, label]) => (
            <button type="button" key={id} aria-pressed={section === id} aria-controls={section === id ? `pr-${id}` : undefined} onClick={() => pick(id)}>
              {label}
            </button>
          ))}
        </nav>
        <RecordSection id="numbers" number="01" title="Your numbers" hidden={section !== 'numbers'}>
          <dl className="pr-fields">
            <RecordRow label="BMI" value={bmi != null ? String(bmi) : 'Not worked out'}
              note={bmi != null ? <span style={{ color: bmiColor(bmi) }}>{bmiLabel(bmi)}</span> : 'Needs your weight and height'} />
            <RecordRow label="Body fat" value={fat.latest ? `${fat.latest.value}%` : 'Not measured'}
              actions={[{ label: fat.latest ? 'Update body fat' : 'Add body fat', onClick: () => openLog('bodyfat') }]} />
            <RecordRow label="Height" value={height.latest ? `${height.latest.value} cm` : 'Not measured'}
              actions={[{ label: height.latest ? 'Update height' : 'Add height', onClick: () => openLog('height') }]} />
            {/* What the member is training for reinterprets the figure's changes; tapping the current choice clears it. */}
            <div className="pr-row" data-training-for>
              <dt>Training for</dt>
              <dd>
                <span className="pr-value">
                  {focus ? FOCUS_LABEL[focus] : 'Not stated'}
                  <small>{focus ? FOCUS_BLURB[focus] : 'Pick one and each measurement will say whether it moved the way you want.'}</small>
                </span>
                <span role="radiogroup" aria-label="Training for" className="pr-segment">
                  {(['bulking', 'cutting', 'maintaining'] as TrainingFocus[]).map((f) => (
                    <button key={f} type="button" role="radio" aria-checked={focus === f} onClick={async () => {
                      const next = focus === f ? null : f;
                      const previous = focus;
                      setFocus(next);
                      try {
                        await setTrainingFocus(memberId, next);
                      } catch (err) {
                        setFocus(previous);
                        toast.error(errorMessage(err, 'Could not save that'));
                      }
                    }}>{FOCUS_LABEL[f]}</button>
                  ))}
                </span>
              </dd>
            </div>
          </dl>
        </RecordSection>

        <RecordSection id="measurements" number="02" title={`Measurements · ${measuredSites} of 9`} hidden={section !== 'measurements'}>
          <BodyMap data={mapData} focus={focus} onLogRegion={(region) => openLog(({ core: 'waist', thighs: 'legs' } as Partial<Record<BodyRegionKey, FieldKey>>)[region] ?? region)} />
        </RecordSection>

        <RecordSection id="history" number="03" title="History" hidden={entries.length === 0 || section !== 'history'}
          action={entries.length > 5 ? { label: `See all ${entries.length}`, to: '/member/progress/readings' } : undefined}>
          <dl className="pr-fields">
            {history.map((e) => {
              const values = FIELDS.filter((f) => f.key !== 'weight' && e[f.key] != null)
                .map((f) => `${f.label} ${e[f.key]}${f.unit === '%' ? '%' : ` ${f.unit}`}`);
              return (
                <RecordRow key={e.id} label={new Date(`${e.date}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  value={confirmDel === e.id ? 'Delete this reading?' : e.weight != null ? `${e.weight} kg` : 'No weight'}
                  note={confirmDel === e.id ? 'Every number from this day goes. This cannot be undone.' : values.length ? values.join(' · ') : undefined}
                  actions={confirmDel === e.id
                    ? [{ label: 'Delete it', onClick: () => void removeReading(e.id) }, { label: 'Keep it', onClick: () => setConfirmDel(null) }]
                    : [{ label: 'Edit', onClick: () => editReading(e) }, { label: 'Delete', onClick: () => setConfirmDel(e.id) }]} />
              );
            })}
          </dl>
        </RecordSection>

      </article>
    </>
  );
}
