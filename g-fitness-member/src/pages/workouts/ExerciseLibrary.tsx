import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { useNavigate } from 'react-router-dom';
import { ArrowLeft, ArrowUpRight, Barbell, CaretRight, Lock, MagnifyingGlass, Plus, SlidersHorizontal, Timer, Video } from '@phosphor-icons/react';
import CenteredDialog from '../../components/ui/CenteredDialog';
import { SkeletonList } from '../../components/ui/Skeleton';
import { TextInput } from '../../components/ui/Field';
import { NocButton } from '../../components/ui/noc';
import { useFeatures } from '../../hooks/useFeatures';
import { isEnabled } from '../../lib/api/planFeatures';
import { listExercises, type Exercise } from '../../lib/api/workoutSets';
import { lastSetsFor, listRoutines, type LastSet, type Routine } from '../../lib/api/routines';
import { listExerciseMedia, type ExerciseMedia } from '../../lib/api/exerciseMedia';
import ExerciseGuide from '../../components/workout/ExerciseGuide';
import AtYourGym from '../../components/workout/AtYourGym';
import { iconFor } from '../../components/workout/workoutFx';

/**
 * The gym's exercise catalogue (0050), browsable — the same list the tracker
 * and routines pick from, so what you find here is what you can log.
 *
 * Tapping one shows what it is, what you did last time (your own sets, from
 * `member_last_sets`), a link out to form videos, and "Add to a routine", which
 * opens the routine editor with it already added. Browsing is free; adding goes
 * through the tracker's gate, and says so with a lock rather than hiding.
 *
 * Since 0121 the sheet shows the gym's own guide (photo, video, cues, steps),
 * and an exercise the gym hid for itself is left out of this list. The guide is
 * never locked: how to do a movement safely is not a paid feature.
 */

const GROUP_LABEL: Record<string, string> = {
  chest: 'Chest', back: 'Back', legs: 'Legs', shoulders: 'Shoulders', arms: 'Arms',
  core: 'Core', cardio: 'Cardio', full_body: 'Full body',
};
const groupLabel = (g: string) => GROUP_LABEL[g] ?? g.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const equipmentLabel = (e: string) => e.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
const ILLUSTRATED_GROUPS = new Set(['chest', 'back', 'legs', 'shoulders', 'arms', 'core', 'cardio', 'full_body']);

function lastLine(sets: LastSet[]): string {
  return sets.map((s) => s.durationSeconds != null
    ? `${s.durationSeconds}s`
    : `${s.weightKg != null ? `${s.weightKg} kg × ` : ''}${s.reps ?? '—'}`).join(' · ');
}

export default function ExerciseLibrary({ memberId }: { memberId: string | null }) {
  const navigate = useNavigate();
  const { features } = useFeatures();
  const locked = features != null && !isEnabled(features, 'workout_tracker');

  const [exercises, setExercises] = useState<Exercise[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState('all');
  const [categoryOpen, setCategoryOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [format, setFormat] = useState<'all' | 'video' | 'timed'>('all');
  const [open, setOpen] = useState<Exercise | null>(null);
  const [last, setLast] = useState<LastSet[] | null | undefined>(undefined);
  const [routines, setRoutines] = useState<Routine[] | null>(null);
  const [picking, setPicking] = useState(false);
  const [media, setMedia] = useState<Map<string, ExerciseMedia>>(new Map());
  const listRef = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const lastRequest = useRef(0);

  useLayoutEffect(() => {
    const body = listRef.current?.parentElement;
    if (!body) return;
    body.scrollTop = open ? 0 : listScroll.current;
    const frame = requestAnimationFrame(() => { body.scrollTop = open ? 0 : listScroll.current; });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  const browse = (value: string, trigger: HTMLButtonElement) => {
    triggerRef.current = trigger;
    listScroll.current = 0;
    setGroup(value);
    setQuery('');
    setFormat('all');
    setFiltersOpen(false);
    setCategoryOpen(true);
  };
  const close = () => {
    if (open) { setOpen(null); return; }
    setCategoryOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus({ preventScroll: true }));
  };

  useEffect(() => {
    void (async () => {
      try {
        const [list, m] = await Promise.all([listExercises(), listExerciseMedia()]);
        // The gym hid these for itself (0121) - gone from its members' list.
        setExercises(list.filter((e) => !m.get(e.id)?.hidden));
        setMedia(m);
      } catch { setFailed(true); }
    })();
  }, []);

  const groups = useMemo(() => [...new Set((exercises ?? []).map((e) => e.muscleGroup))], [exercises]);
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (exercises ?? []).filter((e) =>
      (group === 'all' || e.muscleGroup === group) && (format === 'all' || format === 'timed' && e.isTimed || format === 'video' && !!media.get(e.id)?.videoUrl)
      && (!q || e.name.toLowerCase().includes(q) || e.equipment.includes(q) || e.muscleGroup.includes(q)));
  }, [exercises, group, query, format, media]);

  const show = (e: Exercise) => {
    listScroll.current = listRef.current?.parentElement?.scrollTop ?? 0;
    const request = ++lastRequest.current;
    setOpen(e);
    setLast(undefined);
    setPicking(false);
    void (async () => {
      const m = await lastSetsFor([e.id]).catch(() => null);
      if (request === lastRequest.current) setLast(m ? m.get(e.id) ?? [] : null);
    })();
  };

  const startAdd = async () => {
    if (!open) return;
    if (locked) { navigate('/member/track'); return; }
    if (!routines && memberId) setRoutines(await listRoutines(memberId).catch(() => []));
    setPicking(true);
  };
  const addTo = (routineId: string) => {
    if (!open) return;
    navigate(`/member/track/routine/${routineId}`, { state: { addExerciseId: open.id } });
  };

  if (failed) return <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>The exercise list could not be loaded just now.</p>;
  if (!exercises) return <SkeletonList />;

  return (
    <>
      <section className="learning-muscle-browser" aria-label="Browse muscle groups">
        <div className="learning-muscle-heading"><h2>Explore muscle groups</h2><button type="button" aria-haspopup="dialog" onClick={event => browse('all', event.currentTarget)}>All <span>{exercises.length}</span></button></div>
        <div className="learning-muscle-grid">{groups.map((g, groupIndex) => {
          const members = exercises.filter(e => e.muscleGroup === g);
          const photo = members.map(e => media.get(e.id)?.photoUrl).find(Boolean);
          const Glyph = iconFor({ name: '', muscleGroup: g, isTimed: false, equipment: members[0]?.equipment });
          return <button key={g} type="button" aria-haspopup="dialog" aria-label={`${groupLabel(g)}, ${members.length} ${members.length === 1 ? 'guide' : 'guides'}`} className="learning-muscle-tile" onClick={event => browse(g, event.currentTarget)}><span className="learning-muscle-stage"><span className="learning-muscle-number" aria-hidden="true">{String(groupIndex + 1).padStart(2, '0')}</span>{ILLUSTRATED_GROUPS.has(g) ? <span className="learning-muscle-art" style={{ '--muscle-art': `url('/images/muscle-guides/${g}.webp')` } as CSSProperties} aria-hidden="true" /> : photo ? <img src={photo} alt="" loading="lazy" /> : <Glyph size={31} weight="duotone" />}<span className="learning-muscle-ground" aria-hidden="true" /></span><span className="learning-muscle-caption"><span><strong>{groupLabel(g)}</strong><small>{members.length} {members.length === 1 ? 'guide' : 'guides'}</small></span><span className="learning-muscle-open" aria-hidden="true"><ArrowUpRight size={16} /></span></span></button>;
        })}</div>
      </section>
      <CenteredDialog fullScreen open={categoryOpen} onClose={close} className="learning-category-sheet"
        title={open?.name ?? (group === 'all' ? 'All exercise guides' : `${groupLabel(group)} exercises`)}
        subtitle={open ? `${groupLabel(open.muscleGroup)} · ${equipmentLabel(open.equipment)} · ${open.isTimed ? 'measured in time' : 'reps and weight'}` : `${exercises.filter(e => group === 'all' || e.muscleGroup === group).length} guides · Choose a movement to learn more`}
        footer={open && !picking ? <NocButton variant="action" className="w-full" onClick={() => void startAdd()} icon={locked ? <Lock size={15} /> : <Plus size={15} weight="bold" />}>{locked ? 'Routines are not on your plan' : 'Add to a routine'}</NocButton> : undefined}>
      <div ref={listRef} hidden={open != null}>
      <div className="learning-guide-search-row">
      <label className="flex items-center" style={{
        scrollMarginTop: 16, gap: 10, height: 46, padding: '0 14px', borderRadius: 'var(--radius-btn)',
        background: 'var(--color-surface)', border: '1px solid var(--color-hairline)',
      }}>
        <MagnifyingGlass size={17} aria-hidden style={{ color: 'var(--color-text-muted)', flex: 'none' }} />
        <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search exercises"
          aria-label="Search exercises" className="flex-1 min-w-0"
          style={{ border: 'none', background: 'transparent', height: 44, padding: 0, fontSize: 14.5 }} />
      </label>
      <button type="button" className="learning-filter-button" aria-label="Filter guides" data-active={format !== 'all'} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(value => !value)}><SlidersHorizontal size={19} /></button>
      </div>

      <div hidden={!filtersOpen} className="learning-guide-filters learning-kind-filters" role="group" aria-label="Guide format">{([['all', 'All guides'], ['video', 'With video'], ['timed', 'Timed']] as const).map(([value, label]) => <button key={value} type="button" aria-pressed={format === value} onClick={() => setFormat(value)}>{label}</button>)}</div>

      {visible.length === 0 ? (
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
          {query ? `Nothing matches “${query}”. Try a shorter search.` : 'No guides match these filters. Try another group or format.'}
        </p>
      ) : (
        <section className="learning-category-list">
          <h3 className="learning-category-results">{query || format !== 'all' ? 'Matching guides' : 'Exercise guides'}<span>{visible.length}</span></h3>
          <div className="noc-rows">
            {visible.map((e, i) => (
              <button key={e.id} onClick={() => show(e)} className="learning-guide-row w-full flex items-center text-left noc-press-soft"
                style={{ gap: 12, minHeight: 56, padding: '10px 0', borderBottom: i === visible.length - 1 ? 'none' : '1px solid var(--color-separator)' }}>
                <span className="learning-guide-thumb" aria-hidden="true">{media.get(e.id)?.photoUrl ? <img src={media.get(e.id)!.photoUrl!} alt="" loading="lazy" /> : e.isTimed ? <Timer size={24} weight="duotone" /> : <Barbell size={25} weight="duotone" />}</span>
                <span className="flex-1 min-w-0">
                  <span className="block truncate" style={{ fontSize: 14.5, fontWeight: 600, color: 'var(--color-text-primary)' }}>{e.name}</span>
                  <span className="block" style={{ fontSize: 12, marginTop: 2, color: 'var(--color-text-secondary)' }}>
                    {equipmentLabel(e.equipment)}{group !== 'all' || query ? ` · ${groupLabel(e.muscleGroup)}` : ''}
                  </span>
                </span>
                {media.get(e.id)?.videoUrl && (
                  <Video size={15} aria-label="Has a video" style={{ color: 'var(--color-primary-300)', flex: 'none' }} />
                )}
                {e.isTimed && (
                  <span className="inline-flex items-center flex-none" style={{ gap: 4, fontSize: 12, color: 'var(--color-primary-300)' }}>
                    <Timer size={14} aria-hidden /> Timed
                  </span>
                )}
                <CaretRight size={15} aria-hidden className="flex-none" style={{ color: 'var(--color-text-muted)' }} />
              </button>
            ))}
          </div>
        </section>
      )}
      </div>
        {open && (
          <div className="flex flex-col" style={{ gap: 16 }}>
            <button type="button" className="learning-category-back" onClick={() => setOpen(null)}><ArrowLeft size={16} aria-hidden="true" />Back to {group === 'all' ? 'all guides' : groupLabel(group).toLowerCase()}</button>
            <div>
              <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-primary-300)' }}>Your last time</p>
              <p style={{ fontSize: 14, marginTop: 4, color: 'var(--color-text-primary)' }}>
                {last === undefined ? '…'
                  : last === null ? 'Could not be read just now.'
                  : last.length === 0 ? 'Not logged yet — it will show here after your first session with it.'
                  : lastLine(last)}
              </p>
            </div>
            <ExerciseGuide name={open.name} libraryCues={open.cues} librarySteps={open.steps}
              media={media.get(open.id) ?? null} />
            <AtYourGym exerciseId={open.id} />

            {picking && (
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-primary-300)' }}>Add it to</p>
                <div style={{ marginTop: 4 }}>
                  {(routines ?? []).map((r) => (
                    <button key={r.id} onClick={() => addTo(r.id)} className="w-full flex items-center justify-between text-left noc-press-soft"
                      style={{ padding: '12px 0', borderBottom: '1px solid var(--color-separator)', fontSize: 14.5, color: 'var(--color-text-primary)' }}>
                      {r.name}
                      <span style={{ fontSize: 12, color: 'var(--color-text-muted)' }}>{r.exercises.length} exercises</span>
                    </button>
                  ))}
                  <button onClick={() => addTo('new')} className="w-full flex items-center text-left noc-press-soft"
                    style={{ gap: 8, padding: '12px 0', fontSize: 14.5, fontWeight: 600, color: 'var(--color-secondary)' }}>
                    <Plus size={15} weight="bold" aria-hidden /> A new routine
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </CenteredDialog>
    </>
  );
}
