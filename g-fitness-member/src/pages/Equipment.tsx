import { useEffect, useMemo, useState } from 'react';
import { ImagePlus } from 'lucide-react';
import { useLocation } from 'react-router-dom';
import { Barbell, Bicycle, Armchair, Gear, PersonSimpleRun, type Icon } from '@phosphor-icons/react';

/** A photo-less machine's tile icon, from its category (2026-11-07). */
const kindIcon = (cat: string): Icon => {
  const c = cat.toLowerCase();
  if (/cardio|tread|bike|row/.test(c)) return /bike/.test(c) ? Bicycle : PersonSimpleRun;
  if (/bench|rack/.test(c)) return Armchair;
  if (/free|weight|dumb|barbell|plate/.test(c)) return Barbell;
  return Gear;
};
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { Field, TextInput } from '../components/ui/Field';
import GlassSheet from '../components/ui/GlassSheet';
import { Page, PageTitle } from '../components/ui/page';
import './membership-page-theme.css';
import { LineRow, NocButton, Panel, SectionHead, StatusPill } from '../components/ui/noc';
import { errorMessage } from '../utils/errorMessage';
import {
  CATEGORY_WORDS, listEquipment, myOpenReports, reportEquipment, STATUS_WORDS, type EquipmentItem,
} from '../lib/api/equipment';
import { ZoomImg } from '../components/ui/PhotoViewer';
import { CameraButton } from '../components/ui/CameraCapture';

/**
 * The gym's equipment (0184): what there is, how many, where in the gym, and
 * what is under repair. Tap one for the exercises that use it and to report a
 * problem — once per item until the desk fixes it. Shared by members and
 * coaches (/member/equipment, /trainer/equipment).
 */
export default function Equipment() {
  const trainer = useLocation().pathname.startsWith('/trainer');
  const [items, setItems] = useState<EquipmentItem[] | null | undefined>(undefined);
  const [reported, setReported] = useState<Set<string>>(new Set());
  const [open, setOpen] = useState<EquipmentItem | null>(null);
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

  const groups = new Map<string, EquipmentItem[]>();
  for (const i of items ?? []) groups.set(i.category, [...(groups.get(i.category) ?? []), i]);

  return (
    <Page className={trainer ? undefined : 'member-compact-page membership-themed-page'}>
      <PageTitle title="Equipment" subtitle="Find equipment and see how to use it." back fallback={trainer ? '/trainer/home' : '/member/home'} />
      {items === undefined ? <SkeletonList count={4} />
        : items === null ? <Panel className={trainer ? undefined : "membership-page-section"}><p style={{ fontSize: 13.5, color: 'var(--color-secondary)' }}>The equipment list could not be loaded.</p></Panel>
        : items.length === 0 ? <Panel className={trainer ? undefined : "membership-page-section"}><p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>Your gym has not listed its equipment yet.</p></Panel>
        : [...groups.entries()].map(([cat, list]) => (
          <div key={cat} className={trainer ? undefined : 'membership-page-section'} data-equipment-group={cat}>
            <SectionHead title={CATEGORY_WORDS[cat] ?? cat} meta={String(list.length)} />
            {list.map((i, n) => (
              <LineRow key={i.id} last={n === list.length - 1}
                // The owner's photo of the machine (admin Equipment → Photo), large; none yet, a tile with the kind's icon
                // in the gym's colours (2026-11-07: "it should show the picture of the actual machine").
                gutter={i.photoUrl
                  ? <img src={i.photoUrl} alt="" width={64} height={64} data-equipment-photo style={{ width: 64, height: 64, borderRadius: 14, objectFit: 'cover', display: 'block' }} />
                  : (() => { const K = kindIcon(i.category); return (
                    <span aria-hidden className="more-tile shop-tile grid place-items-center" data-equipment-tile
                      style={{ width: 64, height: 64, borderRadius: 14, ['--k' as string]: `${(n * 41) % 100}%`, animation: 'none' }}>
                      <K size={28} weight="duotone" />
                    </span>); })()}
                gutterWidth={76}
                title={i.quantity > 1 ? `${i.name} ×${i.quantity}` : i.name}
                meta={[i.locationNote, i.exercises.length ? `${i.exercises.length} exercise${i.exercises.length === 1 ? '' : 's'}` : null].filter(Boolean).join(' · ') || undefined}
                action={i.status === 'available' ? undefined : <StatusPill label={STATUS_WORDS[i.status]} tone="action" />}
                dim={i.status !== 'available'}
                onClick={() => setOpen(i)} />
            ))}
          </div>
        ))}

      <GlassSheet open={open !== null} onClose={() => { setOpen(null); setNote(''); setPhoto(null); }}
        title={open?.name ?? ''} subtitle={open ? [STATUS_WORDS[open.status], open.locationNote, open.quantity > 1 ? `${open.quantity} of them` : null].filter(Boolean).join(' · ') : undefined}
        footer={open && !reported.has(open.id) ? (
          <NocButton className="w-full" disabled={busy || note.trim().length < 3} onClick={() => void send()}>Report a problem</NocButton>
        ) : undefined}>
        {open && (
          <div className="flex flex-col" style={{ gap: 12 }}>
            {open.photoUrl && <ZoomImg src={open.photoUrl} alt="" label={open.name} style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 16 }} />}
            {open.notes && <p style={{ fontSize: 13.5, color: 'var(--color-text-secondary)' }}>{open.notes}</p>}
            {open.exercises.length > 0 && (
              <div>
                <p style={{ fontSize: 12, fontWeight: 600, color: 'var(--color-primary-300)' }}>Exercises that use it</p>
                <p style={{ fontSize: 13.5, marginTop: 4, color: 'var(--color-text-primary)' }}>{open.exercises.map((e) => e.name).join(' · ')}</p>
              </div>
            )}
            {reported.has(open.id) ? (
              <p data-reported style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>You reported a problem with this — the desk has it, and you will be told when it is fixed.</p>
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
