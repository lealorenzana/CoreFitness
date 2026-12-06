import { createElement, useEffect, useMemo, useState } from 'react';
import { ImagePlus, Search, Wrench, X } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Barbell, Bicycle, Armchair, Gear, PersonSimpleRun, type Icon } from '@phosphor-icons/react';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { Field, TextInput } from '../components/ui/Field';
import GlassSheet from '../components/ui/GlassSheet';
import { Page, PageTitle } from '../components/ui/page';
import '../components/shop/shop.css';
import './equipment.css';
import { Chip, NocButton, Panel, StatusPill } from '../components/ui/noc';
import { errorMessage } from '../utils/errorMessage';
import {
  CATEGORY_WORDS, listEquipment, myOpenReports, reportEquipment, STATUS_WORDS, type EquipmentItem,
} from '../lib/api/equipment';
import { ZoomImg } from '../components/ui/PhotoViewer';
import { CameraButton } from '../components/ui/CameraCapture';

/** A photo-less machine's tile icon, from its kind and name (2026-11-07; the name since 2026-12-06, so a bike reads as one). */
const kindIcon = (words: string): Icon => {
  const c = words.toLowerCase();
  if (/bike|cycle/.test(c)) return Bicycle;
  if (/cardio|tread|row|run/.test(c)) return PersonSimpleRun;
  if (/bench|rack/.test(c)) return Armchair;
  if (/free|weight|dumb|barbell|plate|kettle/.test(c)) return Barbell;
  return Gear;
};

/**
 * The gym's equipment (0184), as a floor guide (owner 2026-12-06): a header that stays put, search by machine, place or
 * exercise, kind chips that filter, what is not ready to use, then each kind as a box of photo tiles. Tap one for
 * the exercises that use it and to report a problem, once per item until the desk fixes it. Shared by members and
 * coaches (/member/equipment, /trainer/equipment).
 */
export default function Equipment() {
  const trainer = useLocation().pathname.startsWith('/trainer');
  const [items, setItems] = useState<EquipmentItem[] | null | undefined>(undefined);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<EquipmentItem | null>(null);
  const [query, setQuery] = useState('');
  const [kind, setKind] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [photo, setPhoto] = useState<File | null>(null);
  const photoUrl = useMemo(() => (photo ? URL.createObjectURL(photo) : null), [photo]);
  useEffect(() => () => { if (photoUrl) URL.revokeObjectURL(photoUrl); }, [photoUrl]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const [list, mine] = await Promise.all([listEquipment(), myOpenReports()]);
      setItems(list);
      setReported(mine);
    })();
  }, []);

  const send = async () => {
    if (!open) return;
    setBusy(true);
    try {
      await reportEquipment(open.id, note, photo);
      setReported((s) => new Set(s).add(open.id));
      setNote(''); setPhoto(null);
      toast.success('Thanks. The front desk has it.');
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const q = query.trim().toLowerCase();
  const matches = (i: EquipmentItem) => (!kind || i.category === kind) && (!q
    || [i.name, i.locationNote ?? '', CATEGORY_WORDS[i.category] ?? i.category, ...i.exercises.map((e) => e.name)].some((w) => w.toLowerCase().includes(q)));
  const kinds = new Map<string, number>();
  for (const i of items ?? []) kinds.set(i.category, (kinds.get(i.category) ?? 0) + 1);
  const groups = new Map<string, EquipmentItem[]>();
  for (const i of (items ?? []).filter(matches)) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);
  const notReady = (items ?? []).filter((i) => i.status !== 'available');

  const tile = (i: EquipmentItem, n: number) => (
    <button key={i.id} type="button" className="shop-tile2 eq-tile" data-dim={i.status !== 'available' || undefined}
      data-equipment-item={i.name} style={{ ['--n' as string]: n }} onClick={() => setOpen(i)}
      aria-label={[i.name, i.quantity > 1 ? `${i.quantity} of them` : null, i.status === 'available' ? null : STATUS_WORDS[i.status], i.locationNote].filter(Boolean).join(', ')}>
      <span className="shop-tile2__art">
        {/* The owner's photo of the machine (admin Equipment → Photo); none yet, its kind's mark on a tile in the gym's colours. */}
        {i.photoUrl
          ? <span className="shop-art"><img src={i.photoUrl} alt="" loading="lazy" data-equipment-photo /></span>
          : <span aria-hidden className="shop-art more-tile shop-tile" data-equipment-tile style={{ ['--k' as string]: `${(n * 41) % 100}%` }}>
              {createElement(kindIcon(`${i.category} ${i.name}`), { size: 30, weight: 'duotone' })}
              {createElement(kindIcon(`${i.category} ${i.name}`), { size: 150, weight: 'thin', className: 'shop-art__ghost' })}
            </span>}
        {i.status !== 'available'
          ? <span className="shop-card__tag"><StatusPill label={STATUS_WORDS[i.status]} tone="action" /></span>
          : i.quantity > 1 && <span className="shop-card__tag eq-qty">×{i.quantity}</span>}
      </span>
      <span className="shop-tile2__name">{i.name}</span>
      {i.locationNote && <span className="shop-card__sub">{i.locationNote}</span>}
      {i.exercises.length > 0 && <span className="shop-tile2__foot"><span className="eq-uses">{i.exercises.length} exercise{i.exercises.length === 1 ? '' : 's'}</span></span>}
    </button>
  );

  return (
    <Page className="member-compact-page">
      <PageTitle title="Equipment" subtitle="Find equipment and see how to use it." back fallback={trainer ? '/trainer/home' : '/member/home'} />
      {items === undefined ? <SkeletonList count={4} />
        : items === null ? <Panel><p style={{ fontSize: 13.5, color: 'var(--color-secondary)' }}>The equipment list could not be loaded.</p></Panel>
        : items.length === 0 ? <Panel><p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>Your gym has not listed its equipment yet.</p></Panel>
        : (
          <>
            <label className="eq-search">
              <Search size={17} aria-hidden />
              <TextInput type="search" aria-label="Search equipment" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search a machine or exercise" />
              {query && <button type="button" className="eq-search__clear" aria-label="Clear the search" onClick={() => setQuery('')}><X size={16} /></button>}
            </label>
            {kinds.size > 1 && (
              <div className="shop-chips" data-equipment-kinds>
                <Chip label={`All ${items.length}`} on={kind === null} onClick={() => setKind(null)} />
                {[...kinds.entries()].map(([k, n]) => <Chip key={k} label={`${CATEGORY_WORDS[k] ?? k} ${n}`} on={kind === k} onClick={() => setKind(kind === k ? null : k)} />)}
              </div>
            )}
            {notReady.length > 0 && !q && !kind && (
              <section className="eq-alert" data-equipment-not-ready>
                <p className="eq-alert__head"><Wrench size={15} aria-hidden />Not ready to use</p>
                {notReady.map((i) => (
                  <button key={i.id} type="button" className="eq-alert__row" onClick={() => setOpen(i)}>
                    <span className="min-w-0 flex-1">
                      <span className="eq-alert__name">{i.name}</span>
                      <span className="eq-alert__meta">{[i.quantity > 1 ? `All ${i.quantity}` : null, i.locationNote].filter(Boolean).join(' · ') || (CATEGORY_WORDS[i.category] ?? i.category)}</span>
                    </span>
                    <StatusPill label={STATUS_WORDS[i.status]} tone="action" />
                  </button>
                ))}
              </section>
            )}
            {groups.size === 0 ? (
              <p className="eq-empty" data-equipment-none>Nothing here matches{q ? ` "${query.trim()}"` : ''}.</p>
            ) : [...groups.entries()].map(([cat, list]) => (
              <section key={cat} className="shop-reveal shop-anchor" data-equipment-group={cat}>
                <div className="eq-kind"><h2>{CATEGORY_WORDS[cat] ?? cat}</h2><span>{list.length}</span></div>
                <div className="shop-grid">{list.map(tile)}</div>
              </section>
            ))}
          </>
        )}

      <GlassSheet open={open !== null} onClose={() => { setOpen(null); setNote(''); setPhoto(null); }}
        title={open?.name ?? ''} subtitle={open ? CATEGORY_WORDS[open.category] ?? open.category : undefined}
        footer={open && !reported.has(open.id) ? (
          <NocButton className="w-full" disabled={busy || note.trim().length < 3} onClick={() => void send()}>Report a problem</NocButton>
        ) : undefined}>
        {open && (
          <div className="flex flex-col" style={{ gap: 14 }}>
            {open.photoUrl && <ZoomImg src={open.photoUrl} alt="" label={open.name} style={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'cover', borderRadius: 16 }} />}
            <dl className="eq-facts" data-equipment-facts>
              <div className="eq-fact"><dt>Status</dt><dd>{STATUS_WORDS[open.status]}</dd></div>
              <div className="eq-fact"><dt>How many</dt><dd>{open.quantity}</dd></div>
              <div className="eq-fact"><dt>Where</dt><dd>{open.locationNote ?? 'Ask the desk'}</dd></div>
            </dl>
            {open.notes && <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>{open.notes}</p>}
            {open.exercises.length > 0 && (
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-primary-300)' }}>Exercises that use it</p>
                <div className="eq-ex">{open.exercises.map((e) => <span key={e.id}>{e.name}</span>)}</div>
              </div>
            )}
            {reported.has(open.id) ? (
              <p data-reported style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>You reported a problem with this. The desk has it, and you will be told when it is fixed.</p>
            ) : (
              <>
                <Field label="Something wrong with it?">
                  <TextInput aria-label="What is wrong" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} placeholder="The seat pin is stuck, a cable is frayed…" />
                </Field>
                <div className="flex items-center" style={{ gap: 12 }} data-report-photo>
                  {photoUrl && <img src={photoUrl} alt="The photo you added" style={{ width: 52, height: 52, borderRadius: 10, objectFit: 'cover' }} />}
                  <label className="inline-flex items-center gap-1.5 cursor-pointer" style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-secondary)' }}>
                    <ImagePlus size={15} aria-hidden="true" />{photo ? 'Change photo' : 'Upload a photo'}
                    <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" aria-label="Photo of the problem"
                      onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) setPhoto(f); }} />
                  </label>
                  <CameraButton title="Photo of the problem" onFile={setPhoto}
                    className="inline-flex items-center gap-1.5" style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-secondary)' }} />
                  {photo && <button type="button" onClick={() => setPhoto(null)} style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>Remove</button>}
                </div>
              </>
            )}
          </div>
        )}
      </GlassSheet>
    </Page>
  );
}
