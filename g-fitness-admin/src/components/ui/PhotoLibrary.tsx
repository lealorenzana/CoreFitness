import { useEffect, useState } from 'react';
import { Images } from 'lucide-react';
import Modal from './Modal';
import { photoLibrary, type LibraryPhoto } from '../../lib/api/storageTidy';

/**
 * "Choose from your photos" (task 4): the gym's earlier pictures in a grid, so
 * one is picked again instead of uploaded twice. Picking hands back its URL,
 * the same kind an upload returns. Hidden before 0288.
 */
export function PhotoLibraryButton({ onPick, disabled, className, style }: {
  onPick: (url: string) => void; disabled?: boolean; className?: string; style?: React.CSSProperties;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className={className} style={style} disabled={disabled} onClick={() => setOpen(true)} data-photo-library-button>
        <Images size={15} aria-hidden="true" />Choose from your photos
      </button>
      {open && <PhotoLibrary onClose={() => setOpen(false)} onPick={(u) => { setOpen(false); onPick(u); }} />}
    </>
  );
}

function PhotoLibrary({ onClose, onPick }: { onClose: () => void; onPick: (url: string) => void }) {
  const [photos, setPhotos] = useState<LibraryPhoto[] | null | undefined>(undefined);
  useEffect(() => { void photoLibrary().then(setPhotos); }, []);
  return (
    <Modal isOpen onClose={onClose} title="Your photos" subtitle="Pick one you uploaded before. It uses no extra space." hideFooter size="lg">
      <div data-photo-library>
        {photos === undefined ? <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>Loading your photos…</p>
          : photos === null ? <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>Your photos could not be loaded. Upload one instead.</p>
          : photos.length === 0 ? <p className="text-[13px]" style={{ color: 'var(--color-text-muted)' }}>No photos yet. The ones you upload appear here.</p>
          : (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(110px, 1fr))', gap: 8, maxHeight: '60vh', overflowY: 'auto' }}>
              {photos.map((p) => (
                <button key={p.path} type="button" onClick={() => onPick(p.url)} aria-label="Use this photo"
                  style={{ aspectRatio: '1', borderRadius: 12, overflow: 'hidden', border: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.14)' }}>
                  <img src={p.url} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
                </button>
              ))}
            </div>
          )}
      </div>
    </Modal>
  );
}
