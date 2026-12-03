import { useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft, ArrowUpRight, BookmarkSimple, Books, Barbell, CheckCircle, Circle, Globe, MagnifyingGlass, Play, Video,
} from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import Disclosure from '../components/ui/Disclosure';
import { TextInput } from '../components/ui/Field';
import { errorMessage } from '../utils/errorMessage';
import {
  listWorkoutResources, linkHost, hasPreview, type WorkoutResourceRow,
} from '../lib/api/workoutResources';
import {
  listSavedResources, saveResource, unsaveResource, setResourceDone, type SavedResource,
} from '../lib/api/savedResources';
import { getCurrentMemberId, getExperienceLevel, type ExperienceLevel } from '../services/bookingService';
import type { ClassLevel } from '../types/db';
import { Page } from '../components/ui/page';
import { Chip, StatusPill } from '../components/ui/noc';
import { CLAMP_2 } from '../components/ui/styles';
import ExerciseLibrary from './workouts/ExerciseLibrary';
import '../components/ui/page-hero.css';
import './learning-library.css';


/** Free learning library: exercise guides, credited external resources and saved links.
 * Programs and the plan builder live in their dedicated screens. Browsing stays free.
 */

type Tab = 'library' | 'exercises' | 'saved';

const LEVEL_LABEL: Record<ClassLevel, string> = {
  beginner: 'Beginner', intermediate: 'Intermediate', advanced: 'Advanced', all_levels: 'All levels',
};

const isVideoLink = (url: string) => {
  try { const link = new URL(url); return /(^|\.)(youtube\.com|youtu\.be|vimeo\.com|loom\.com)$/.test(link.hostname) || /\.(mp4|webm|mov)$/.test(link.pathname); } catch { return false; }
};

/** Same rule as class matching: suggest, never restrict. */
const fitsLevel = (r: WorkoutResourceRow, level: ExperienceLevel | null) =>
  level != null && (r.level === 'all_levels' || r.level === level);

/** A 3:1 preview crop, or the host on a flat tile — never someone else's picture. */
function Thumb({ r, wide }: { r: WorkoutResourceRow; wide?: boolean }) {
  const [broken, setBroken] = useState(false);
  const box = wide
    ? { display: 'block', width: '100%', aspectRatio: '16 / 9', borderRadius: 16, overflow: 'hidden' as const }
    : { width: 64, height: 48, borderRadius: 10, flex: 'none' as const, overflow: 'hidden' as const };
  if (hasPreview(r) && !broken) {
    return (
      <span style={{ ...box, background: 'var(--color-surface)', boxShadow: 'inset 0 0 0 1px var(--color-hairline)' }}>
        <img src={r.image_url as string} alt="" loading="lazy" onError={() => setBroken(true)}
          className="w-full h-full object-cover object-top" />
      </span>
    );
  }
  return (
    <span className="grid place-items-center" aria-hidden style={{
      ...box, color: 'var(--color-primary-300)', background: 'color-mix(in srgb, var(--color-primary) 12%, transparent)',
      boxShadow: 'inset 0 0 0 1px var(--color-hairline)',
    }}>
      <Globe size={wide ? 34 : 20} />
    </span>
  );
}

/** Picked for you as a card you swipe past: the picture leads, the bookmark sits on it. */
function PickCard({ r, saved, canSave, onToggleSave }: {
  r: WorkoutResourceRow; saved: SavedResource | undefined; canSave: boolean; onToggleSave: () => void;
}) {
  return (
    <div className="pick-card">
      <a href={r.url} target="_blank" rel="noopener noreferrer" className="noc-press-soft">
        <Thumb r={r} wide />
        <span className="pick-card-body">
          <span className="pick-card-title">{r.title}<ArrowUpRight size={13} aria-hidden /></span>
          <span className="pick-card-source">{r.provider} · {linkHost(r.url)}</span>
          <span className="flex flex-wrap" style={{ gap: 6, marginTop: 10 }}>
            <StatusPill label={LEVEL_LABEL[r.level]} tone="muted" />
            {r.category && <StatusPill label={r.category} tone="muted" />}
            {saved?.doneAt && <StatusPill label="Done" tone="structure" />}
          </span>
        </span>
      </a>
      {canSave && (
        <button onClick={onToggleSave} aria-pressed={!!saved} className="pick-card-save noc-press"
          aria-label={saved ? `Remove ${r.title} from saved` : `Save ${r.title}`}
          style={{ color: saved ? 'var(--color-secondary)' : 'var(--color-text-primary)' }}>
          <BookmarkSimple size={19} weight={saved ? 'fill' : 'regular'} />
        </button>
      )}
    </div>
  );
}

function ResourceRow({
  r, saved, canSave, onToggleSave, last, showCategory,
}: {
  r: WorkoutResourceRow;
  saved: SavedResource | undefined;
  canSave: boolean;
  onToggleSave: () => void;
  last: boolean;
  showCategory?: boolean;
}) {
  return (
    <div className="flex items-start" style={{
      gap: 12, padding: '14px 0', borderBottom: last ? 'none' : '1px solid var(--color-separator)',
    }}>
      {/* noreferrer: the destination has no business knowing which screen sent them. */}
      <a href={r.url} target="_blank" rel="noopener noreferrer" className="flex-1 min-w-0 flex items-start noc-press-soft" style={{ gap: 12 }}>
        <Thumb r={r} />
        <span className="min-w-0">
          <span className="flex items-start" style={{ gap: 5 }}>
            <span style={{ fontSize: 14.5, lineHeight: 1.35, fontWeight: 600, color: 'var(--color-text-primary)', ...CLAMP_2 }}>{r.title}</span>
            <ArrowUpRight size={13} className="flex-none" style={{ marginTop: 3, color: 'var(--color-text-muted)' }} aria-hidden />
          </span>
          <span className="block" style={{ fontSize: 12, marginTop: 2, color: 'var(--color-text-secondary)' }}>
            {r.provider}<span style={{ color: 'var(--color-text-muted)' }}> · {linkHost(r.url)}</span>
          </span>
          {r.description && (
            <span className="block" style={{ fontSize: 12.5, marginTop: 5, lineHeight: 1.5, color: 'var(--color-text-muted)', ...CLAMP_2 }}>
              {r.description}
            </span>
          )}
          <span className="flex flex-wrap" style={{ gap: 6, marginTop: 8 }}>
            <StatusPill label={LEVEL_LABEL[r.level]} tone="muted" />
            {showCategory && r.category && <StatusPill label={r.category} tone="muted" />}
            {saved?.doneAt && <StatusPill label="Done" tone="structure" />}
          </span>
        </span>
      </a>
      {canSave && (
        <button onClick={onToggleSave} aria-pressed={!!saved}
          aria-label={saved ? `Remove ${r.title} from saved` : `Save ${r.title}`}
          className="flex-none grid place-items-center noc-press"
          style={{ width: 44, height: 44, marginTop: -6, marginRight: -8, color: saved ? 'var(--color-secondary)' : 'var(--color-text-muted)' }}>
          <BookmarkSimple size={21} weight={saved ? 'fill' : 'regular'} />
        </button>
      )}
    </div>
  );
}

export default function Workouts() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [resources, setResources] = useState<WorkoutResourceRow[]>([]);
  const [saved, setSaved] = useState<SavedResource[] | null>(null);
  const [memberId, setMemberId] = useState<string | null>(null);
  const [level, setLevel] = useState<ExperienceLevel | null>(null);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState('');
  const [mine, setMine] = useState(false);
  const [category, setCategory] = useState('all');
  const [kind, setKind] = useState<'all' | 'video' | 'link'>('all');

  const rawTab = params.get('tab');
  const tab: Tab = rawTab === 'library' ? 'library' : rawTab === 'saved' && saved ? 'saved' : 'exercises';
  const setTab = (t: Tab) => setParams(t === 'exercises' ? {} : { tab: t }, { replace: true });

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const rows = await listWorkoutResources();
        if (cancelled) return;
        setResources(rows);
        const id = await getCurrentMemberId().catch(() => null);
        if (!id || cancelled) return;
        setMemberId(id);
        const [lvl, sv] = await Promise.all([
          getExperienceLevel(id).catch(() => null),
          listSavedResources(id),
        ]);
        if (cancelled) return;
        setLevel(lvl);
        setSaved(sv);
      } catch (err) {
        if (!cancelled) toast.error(errorMessage(err, 'Could not load the resource library'));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const savedById = useMemo(() => new Map((saved ?? []).map((s) => [s.resourceId, s])), [saved]);

  const toggleSave = async (r: WorkoutResourceRow) => {
    if (!memberId || !saved) return;
    const was = savedById.get(r.id);
    // Optimistic: the bookmark fills on tap and rolls back if the write fails.
    setSaved(was ? saved.filter((s) => s.resourceId !== r.id)
      : [{ resourceId: r.id, savedAt: new Date().toISOString(), doneAt: null }, ...saved]);
    try {
      if (was) await unsaveResource(memberId, r.id);
      else { await saveResource(memberId, r.id); toast.success('Saved — find it under Saved'); }
    } catch (err) {
      setSaved(saved);
      toast.error(errorMessage(err, 'Could not change your saved list'));
    }
  };

  const toggleDone = async (r: WorkoutResourceRow) => {
    if (!memberId || !saved) return;
    const done = !savedById.get(r.id)?.doneAt;
    setSaved(saved.map((s) => s.resourceId === r.id ? { ...s, doneAt: done ? new Date().toISOString() : null } : s));
    try {
      await setResourceDone(memberId, r.id, done);
    } catch (err) {
      setSaved(saved);
      toast.error(errorMessage(err, 'Could not update that'));
    }
  };

  // ── Library ──
  const q = query.trim().toLowerCase();
  const filtering = q.length > 0 || mine || category !== 'all' || kind !== 'all';
  const matches = useMemo(() => resources.filter((r) =>
    (!mine || fitsLevel(r, level)) && (category === 'all' || (r.category ?? 'More') === category) && (kind === 'all' || (isVideoLink(r.url) ? 'video' : 'link') === kind)
    && (!q || [r.title, r.provider, r.description ?? '', r.category ?? ''].some((f) => f.toLowerCase().includes(q)))),
  [resources, q, mine, level, category, kind]);
  const picked = useMemo(() => {
    const fit = resources.filter((r) => fitsLevel(r, level));
    // Pictures first — the gym chose those to lead — then the gym's own order.
    return [...fit].sort((a, b) => Number(hasPreview(b)) - Number(hasPreview(a)) || a.sort_order - b.sort_order).slice(0, 3);
  }, [resources, level]);
  const categories = useMemo(() => {
    const m = new Map<string, WorkoutResourceRow[]>();
    for (const r of resources) {
      const c = r.category ?? 'More';
      m.set(c, [...(m.get(c) ?? []), r]);
    }
    return [...m.entries()];
  }, [resources]);

  // Only resources the gym still shows: one the admin hid keeps its save (it
  // comes back if they un-hide it) but is not listed or counted meanwhile.
  const savedRows = (saved ?? [])
    .map((s) => ({ s, r: resources.find((x) => x.id === s.resourceId) }))
    .filter((x): x is { s: SavedResource; r: WorkoutResourceRow } => !!x.r);
  const toDo = savedRows.filter((x) => !x.s.doneAt);
  const done = savedRows.filter((x) => x.s.doneAt);

  const row = (r: WorkoutResourceRow, i: number, list: unknown[], showCategory = false) => (
    <ResourceRow key={r.id} r={r} saved={savedById.get(r.id)} canSave={saved != null}
      onToggleSave={() => void toggleSave(r)} last={i === list.length - 1} showCategory={showCategory} />
  );

  return (
    <Page className="member-learning-library">
      <header className="learning-header">
        <div className="learning-topbar"><button type="button" aria-label="Back to Workout" onClick={() => navigate('/member/book-class?tab=workout')}><ArrowLeft size={19} /></button><span>Learn & practice</span><Books size={22} weight="duotone" aria-hidden="true" /></div>
        <h1>Exercise library<span>.</span></h1>
        <p>Form guides, videos and useful resources.<br />Free for every member.</p>
        <div className="learning-header-detail"><span><Barbell size={15} />Know the movement</span><span><Play size={13} />See it in action</span></div>
      </header>
      <div className="learning-tabs" role="group" aria-label="Learning library sections">{([
        ['exercises', 'Guides', Barbell], ['library', 'Resources', Books], ...(saved ? [['saved', 'Saved', BookmarkSimple] as const] : []),
      ] as const).map(([id, label, Icon]) => <button type="button" key={id} aria-pressed={tab === id} onClick={() => setTab(id)}><Icon size={17} weight={tab === id ? 'duotone' : 'regular'} /><span>{label}</span>{id === 'saved' && <small>{savedRows.length}</small>}</button>)}</div>
      <div className="learning-section-intro"><h2>{tab === 'exercises' ? 'Explore the movements' : tab === 'saved' ? 'Your saved resources' : 'Watch, read, learn'}</h2><p>{tab === 'exercises' ? 'Choose a muscle group, then open an exercise for its guide.' : tab === 'saved' ? 'Keep useful links close and mark what you have completed.' : 'Resources selected by your gym, credited to their creators.'}</p></div>
      <div className="learning-content">
      {tab === 'exercises' ? (
        <ExerciseLibrary memberId={memberId} />
      ) : loading ? (
        <SkeletonList />
      ) : tab === 'saved' ? (
        savedRows.length === 0 ? (
          <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
            Nothing saved yet. Bookmark a resource to keep it here and mark it done when you finish.
          </p>
        ) : (
          <>
            <p style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>
              <span style={{ fontWeight: 700, color: 'var(--color-text-primary)' }}>{done.length} of {savedRows.length}</span> done
            </p>
            {toDo.length > 0 && (
              <section className="page-hero-list is-rows">
                <div className="page-list-head">To do<span>{toDo.length}</span></div>
                <div>
                  {toDo.map(({ r }, i) => (
                    <div key={r.id} className="flex items-start" style={{ gap: 4 }}>
                      <button onClick={() => void toggleDone(r)} aria-label={`Mark ${r.title} done`}
                        className="flex-none grid place-items-center noc-press" style={{ width: 36, height: 44, marginTop: 8, color: 'var(--color-text-muted)' }}>
                        <Circle size={22} />
                      </button>
                      <div className="flex-1 min-w-0">{row(r, i, toDo)}</div>
                    </div>
                  ))}
                </div>
              </section>
            )}
            {done.length > 0 && (
              <div className="page-hero-list is-rows"><Disclosure title="Done" meta={String(done.length)} icon={<CheckCircle size={17} />} defaultOpen={toDo.length === 0}>
                {done.map(({ r }, i) => (
                  <div key={r.id} className="flex items-start" style={{ gap: 4 }}>
                    <button onClick={() => void toggleDone(r)} aria-label={`Mark ${r.title} not done`}
                      className="flex-none grid place-items-center noc-press" style={{ width: 36, height: 44, marginTop: 8, color: 'var(--color-primary-300)' }}>
                      <CheckCircle size={22} weight="fill" />
                    </button>
                    <div className="flex-1 min-w-0">{row(r, i, done)}</div>
                  </div>
                ))}
              </Disclosure></div>
            )}
          </>
        )
      ) : (
        <>
          <div className="learning-search-row">
          <label className="flex flex-1 min-w-0 items-center" style={{
            gap: 10, height: 46, padding: '0 14px', borderRadius: 'var(--radius-btn)',
            background: 'var(--color-surface)', border: '1px solid var(--color-hairline)',
          }}>
            <MagnifyingGlass size={17} aria-hidden style={{ color: 'var(--color-text-muted)', flex: 'none' }} />
            <TextInput value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search guides, topics or creators"
              aria-label="Search the library" className="flex-1 min-w-0"
              style={{ border: 'none', background: 'transparent', height: 44, padding: 0, fontSize: 14.5 }} />
          </label>
          </div>
          <div className="learning-kind-filters" role="group" aria-label="Resource format">{([['all', 'All resources'], ['video', 'Video links'], ['link', 'Other links']] as const).map(([value, label]) => <button type="button" key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>{value === 'video' && <Video size={14} />}{label}</button>)}{level && <Chip label={`Suits ${LEVEL_LABEL[level].toLowerCase()}`} on={mine} onClick={() => setMine((m) => !m)} />}</div>
          <div className="learning-categories" role="group" aria-label="Resource categories"><button type="button" aria-pressed={category === 'all'} onClick={() => setCategory('all')}>All topics<small>{resources.length}</small></button>{categories.map(([name, rows]) => <button type="button" key={name} aria-pressed={category === name} onClick={() => setCategory(name)}>{name}<small>{rows.length}</small></button>)}</div>

          {filtering ? (
            <section className="page-hero-list is-rows">
              <div className="page-list-head">Results<span>{matches.length}</span></div>
              {matches.length === 0 ? (
                <p style={{ fontSize: 13, padding: '8px 0 14px', color: 'var(--color-text-muted)' }}>Nothing matches. Try a shorter word.</p>
              ) : (
                <div>{matches.map((r, i) => row(r, i, matches, true))}</div>
              )}
            </section>
          ) : resources.length === 0 ? (
            <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
              Nothing here yet — your gym has not added any resources.
            </p>
          ) : (
            <>
              {picked.length > 0 && (
                <section aria-label="Picked for you">
                  <div className="page-list-head is-bare">Picked for you{level && <span>For {LEVEL_LABEL[level].toLowerCase()}</span>}</div>
                  <div className="pick-rail noc-rows">
                    {picked.map((r) => (
                      <PickCard key={r.id} r={r} saved={savedById.get(r.id)} canSave={saved != null}
                        onToggleSave={() => void toggleSave(r)} />
                    ))}
                  </div>
                </section>
              )}
              <section className="page-hero-list is-rows"><div className="page-list-head">All resources<span>{resources.length}</span></div><div>{resources.map((r, i) => row(r, i, resources, true))}</div></section>
            </>
          )}

          <p className="page-note">
            External links open their original publisher. Your gym curates this collection; each creator keeps credit for their work.
          </p>

        </>
      )}
      </div>
    </Page>
  );
}
