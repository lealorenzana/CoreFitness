import { useMemo, useCallback, useEffect, useState } from 'react';
import { askConfirm } from '../components/ui/ConfirmHost';
import { usePaged } from '../hooks/usePaging';
import Pager from '../components/ui/Pager';
import { Camera, Lock, Trash } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { RecordHead, RecordSection } from '../components/account/record';
import './progress-photos-record.css';
import { Field, Select, TextInput } from '../components/ui/Field';
import DateField from '../components/ui/DateField';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { todayKey } from '../utils/dates';
import {
  addPhoto, deletePhoto, getSharePhotos, myPhotos, setSharePhotos, type Pose, type ProgressPhoto,
} from '../lib/api/photos';
import { cropPhoto } from '../components/ui/PhotoCropper';
import { ZoomImg } from '../components/ui/PhotoViewer';
import './membership-page-theme.css';

const POSES: { id: Pose; label: string }[] = [
  { id: 'front', label: 'Front' }, { id: 'side', label: 'Side' }, { id: 'back', label: 'Back' }, { id: 'other', label: 'Other' },
];
const PAGE_STYLE = 'member-compact-page membership-themed-page membership-themed-photos';
const dateLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

/**
 * Progress photos (0132): the member's own album. Private: only they see it,
 * unless they share it with the coaches they train with (the switch at the
 * top). The gym's owner and desk never see these. Compare puts two side by side.
 */
export default function ProgressPhotos() {
  const [photos, setPhotos] = useState<ProgressPhoto[] | null | undefined>(null);
  const [shared, setShared] = useState(false);
  const [pose, setPose] = useState<Pose>('front');
  const [taken, setTaken] = useState(todayKey());
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [compare, setCompare] = useState<string[]>([]);
  const [filter, setFilter] = useState<Pose | 'all'>('all');

  const load = useCallback(async () => {
    const [p, s] = await Promise.all([myPhotos(), getSharePhotos()]);
    setPhotos(p); setShared(s);
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const add = async (raw: File | undefined) => {
    // A progress photo is portrait, framed the same way each time.
    const file = raw ? await cropPhoto(raw, { aspect: 3 / 4, title: 'Frame your progress photo' }) : null;
    if (!file) return;
    setBusy(true);
    try { await addPhoto(file, pose, taken, note.trim()); setNote(''); toast.success('Added to your album.'); await load(); }
    catch (e) { toast.error(errorMessage(e, 'That photo could not be added')); }
    finally { setBusy(false); }
  };

  const remove = async (p: ProgressPhoto) => {
    if (!(await askConfirm('Delete this photo?', { body: 'It is removed from your album for good.' }))) return;
    setBusy(true);
    try { await deletePhoto(p); setCompare((c) => c.filter((x) => x !== p.id)); toast.success('Deleted.'); await load(); }
    catch (e) { toast.error(errorMessage(e, 'That photo could not be deleted')); }
    finally { setBusy(false); }
  };

  const share = async () => {
    try { await setSharePhotos(!shared); setShared(!shared); toast.success(!shared ? 'Your coaches can now see your album.' : 'Your album is private again.'); }
    catch (e) { toast.error(errorMessage(e, 'That did not work')); }
  };

  // Six photo days to a page; a new pose filter starts on page 1.
  const allDays = useMemo(() => [...new Set((photos ?? []).filter((p) => filter === 'all' || p.pose === filter).map((p) => p.takenOn))], [photos, filter]);
  const days = usePaged(allDays, 6, filter);

  if (photos === null) return <Page className={PAGE_STYLE}><PageTitle back title="Progress photos" /><SkeletonList /></Page>;
  if (photos === undefined) {
    return <Page className={PAGE_STYLE}><PageTitle back title="Progress photos" /><p className="membership-page-section" style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Progress photos are not switched on at your gym yet.</p></Page>;
  }

  const shown = photos.filter((p) => filter === 'all' || p.pose === filter);
  const pair = compare.map((id) => photos.find((p) => p.id === id)).filter(Boolean) as ProgressPhoto[];
  const pick = (id: string) => setCompare((c) => (c.includes(id) ? c.filter((x) => x !== id) : [...c.slice(-1), id]));

  // Settings' document style (owner, 2026-12-07): a plain head, then numbered sections of label and value rows.
  return (
    <Page className={PAGE_STYLE}>
      <PageTitle back fallback="/member/membership?tab=progress" title="Progress photos" />
      <article className="pr-document pp-record" aria-labelledby="pr-doc-title">
        <RecordHead kind="Your progress" title="Your photo album">
          Private to you. Take one every few weeks, same pose and light, and compare any two side by side.
        </RecordHead>

        <RecordSection id="privacy" number="01" title="Who can see them">
          <dl className="pr-fields">
            <div className="pr-row">
              <dt>Album</dt>
              <dd>
                <span className="pr-value">
                  <span className="inline-flex items-center" style={{ gap: 6 }}>{!shared && <Lock size={14} aria-hidden />}{shared ? 'You and your coaches' : 'Only you'}</span>
                  <small>{shared ? 'Coaches you train with can see this album. The front desk never can.' : 'Share it with the coaches you train with. The front desk never sees it.'}</small>
                </span>
                <button type="button" role="switch" aria-checked={shared} className="pp-switch" onClick={() => void share()}
                  aria-label={shared ? 'Stop sharing photos with my coach' : 'Share photos with my coach'}><span /></button>
              </dd>
            </div>
          </dl>
        </RecordSection>

        <RecordSection id="add" number="02" title="Add a photo">
          <div className="pp-form">
            <div className="pp-pair">
              <Field label="Pose">
                <Select value={pose} aria-label="Pose" data-sheet="pose" onChange={(e) => setPose(e.target.value as Pose)}>
                  {POSES.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
                </Select>
              </Field>
              <Field label="Taken on">
                <DateField mode="record" bounds={{ backDays: 365 }} value={taken} label="Taken on" onChange={(v) => setTaken(v || todayKey())} />
              </Field>
            </div>
            <Field label="Note (optional)">
              <TextInput value={note} maxLength={200} aria-label="Note" placeholder="e.g. 68 kg, week 4" onChange={(e) => setNote(e.target.value)} />
            </Field>
            <label className="pp-upload noc-press" data-busy={busy || undefined}>
              <Camera size={18} aria-hidden /> {busy ? 'Adding…' : 'Take or choose a photo'}
              <input type="file" accept="image/*" capture="environment" className="sr-only" disabled={busy} aria-label="Add a progress photo"
                onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />
            </label>
          </div>
        </RecordSection>

        {pair.length === 2 && (
          <RecordSection id="compare" number="03" title="Compare" action={{ label: 'Clear', onClick: () => setCompare([]) }}>
            <div className="grid pp-compare" style={{ gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 8 }}>
              {[...pair].sort((a, b) => a.takenOn.localeCompare(b.takenOn)).map((p) => (
                <figure key={p.id}>
                  {p.url && <ZoomImg src={p.url} alt={`${p.pose} photo from ${dateLabel(p.takenOn)}`} style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', borderRadius: 12 }} />}
                  <figcaption style={{ fontSize: 12, marginTop: 4, color: 'var(--color-text-muted)' }}>{dateLabel(p.takenOn)}{p.note ? ` · ${p.note}` : ''}</figcaption>
                </figure>
              ))}
            </div>
          </RecordSection>
        )}

        <RecordSection id="album" number={pair.length === 2 ? '04' : '03'} title={`Your album · ${photos.length}`}>
          <div className="pp-filters" role="group" aria-label="Show poses">
            {[{ id: 'all' as const, label: 'All' }, ...POSES].map((p) => (
              <button key={p.id} type="button" aria-pressed={filter === p.id} onClick={() => setFilter(p.id)}>{p.label}</button>
            ))}
          </div>
          {photos.length === 0 && <p className="pp-empty">No photos yet. Your first one starts the record.</p>}
          {photos.length > 0 && <p className="pp-hint">Tap two photos to compare them side by side.</p>}
          {days.rows.map((d) => (
            <div key={d} className="pp-day">
              <p className="pp-day-label">{dateLabel(d)}</p>
              <div className="grid" style={{ gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 6 }}>
                {shown.filter((p) => p.takenOn === d).map((p) => (
                  <div key={p.id} style={{ position: 'relative' }}>
                    <button type="button" onClick={() => pick(p.id)} aria-label={`${compare.includes(p.id) ? 'Unpick' : 'Pick'} ${p.pose} photo from ${dateLabel(p.takenOn)}`}
                      style={{ display: 'block', width: '100%', padding: 0, borderRadius: 10, overflow: 'hidden',
                        outline: compare.includes(p.id) ? '3px solid var(--color-primary)' : 'none' }}>
                      {p.url
                        ? <img src={p.url} alt="" loading="lazy" style={{ width: '100%', aspectRatio: '3 / 4', objectFit: 'cover', display: 'block' }} />
                        : <span style={{ display: 'block', aspectRatio: '3 / 4', background: 'var(--color-surface-high)' }} />}
                    </button>
                    <span style={{ position: 'absolute', left: 6, bottom: 6, fontSize: 12, padding: '1px 6px', borderRadius: 6, background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
                      {POSES.find((x) => x.id === p.pose)?.label}
                    </span>
                    <button type="button" onClick={() => void remove(p)} aria-label="Delete photo" disabled={busy}
                      style={{ position: 'absolute', right: 4, top: 4, padding: 4, borderRadius: 8, background: 'rgba(0,0,0,0.6)', color: '#fff' }}>
                      <Trash size={14} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
          <Pager page={days.page} pages={days.pages} total={days.total}
            noun={days.total === 1 ? 'day of photos' : 'days of photos'} onPage={days.setPage} />
        </RecordSection>
      </article>
    </Page>
  );
}
