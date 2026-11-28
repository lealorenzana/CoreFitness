import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { createPortal } from 'react-dom';
import { Camera } from 'lucide-react';

/**
 * Take a photo with the phone's camera or the computer's webcam (task 3,
 * 2026-11-28). `takePhoto({ facing })` opens one in-page window: a live
 * preview, Take, then Retake or Use. It resolves with a JPEG file, or null when
 * the person closes it. The file then goes through the same path as an
 * uploaded one (the cropper for a profile photo, the shrink, the upload).
 * `CameraButton` is the "Use camera" button that sits next to each Upload.
 *
 * The same file lives in both apps (member and admin); keep them identical.
 */

export interface CameraOptions {
  /** 'user' = the front camera (a profile photo), 'environment' = the back one (a receipt, a product). */
  facing?: 'user' | 'environment';
  title?: string;
}

interface Job { opts: CameraOptions; resolve: (f: File | null) => void }
let job: Job | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

// eslint-disable-next-line react-refresh/only-export-components -- a helper shared with this component; only hot reload in development is affected
export function takePhoto(opts: CameraOptions = {}): Promise<File | null> {
  if (job) job.resolve(null);
  return new Promise((resolve) => { job = { opts, resolve }; emit(); });
}

function finish(result: File | null) {
  if (!job) return;
  job.resolve(result);
  job = null;
  emit();
}

const subscribe = (l: () => void) => { listeners.add(l); return () => { listeners.delete(l); }; };
const snapshot = () => job;

/** Mount once near the root of the app. */
export function CameraHost() {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  if (!current) return null;
  return createPortal(<CameraWindow opts={current.opts} />, document.body);
}

/** The "Use camera" button: takes a photo and hands it to `onFile`, the same handler the Upload input uses. */
export function CameraButton({ onFile, facing = 'environment', title, label = 'Use camera', className, style, disabled }: {
  onFile: (file: File) => void; facing?: CameraOptions['facing']; title?: string; label?: string;
  className?: string; style?: CSSProperties; disabled?: boolean;
}) {
  return (
    <button type="button" className={className} style={style} disabled={disabled} data-camera-button
      onClick={() => void takePhoto({ facing, title }).then((f) => { if (f) onFile(f); })}>
      <Camera size={15} aria-hidden="true" />{label}
    </button>
  );
}

const btn: CSSProperties = { flex: 1, height: 42, borderRadius: 12, fontWeight: 600, fontSize: 14,
  border: '1px solid var(--color-border, rgba(255,255,255,0.14))', color: 'inherit', background: 'transparent' };
const primary: CSSProperties = { ...btn, fontWeight: 700, border: 'none', background: 'var(--color-secondary, #F59E0B)', color: '#1a1206' };

function CameraWindow({ opts }: { opts: CameraOptions }) {
  const video = useRef<HTMLVideoElement>(null);
  const [facing, setFacing] = useState<'user' | 'environment'>(opts.facing ?? 'environment');
  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cams, setCams] = useState(0);
  const [shot, setShot] = useState<{ url: string; blob: Blob } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const title = opts.title ?? 'Take a photo';

  // Open the camera; close it whenever the facing changes or the window closes.
  useEffect(() => {
    let alive = true;
    let s: MediaStream | null = null;
    void (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError('This browser cannot open a camera. Use Upload instead.'); return; }
      try {
        s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: facing }, width: { ideal: 1600 } }, audio: false });
        if (!alive) { s.getTracks().forEach((t) => t.stop()); return; }
        setStream(s); setError(null);
        const devices = await navigator.mediaDevices.enumerateDevices().catch(() => []);
        if (alive) setCams(devices.filter((d) => d.kind === 'videoinput').length);
      } catch (e) {
        const name = (e as { name?: string }).name;
        if (alive) setError(name === 'NotAllowedError' ? 'The camera is blocked. Allow it in your browser settings, or use Upload instead.'
          : name === 'NotFoundError' || name === 'OverconstrainedError' ? 'No camera was found on this device. Use Upload instead.'
          : 'The camera could not be opened. Close other apps using it, or use Upload instead.');
      }
    })();
    return () => { alive = false; s?.getTracks().forEach((t) => t.stop()); };
  }, [facing]);

  useEffect(() => { if (video.current && stream) video.current.srcObject = stream; }, [stream, shot]);
  useEffect(() => () => { if (shot) URL.revokeObjectURL(shot.url); }, [shot]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') finish(null); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const take = () => {
    const v = video.current;
    if (!v || !v.videoWidth) return;
    const c = document.createElement('canvas');
    c.width = v.videoWidth; c.height = v.videoHeight;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    // The front camera's preview is mirrored, so the saved photo is too: what you saw is what you get.
    if (facing === 'user') { ctx.translate(c.width, 0); ctx.scale(-1, 1); }
    ctx.drawImage(v, 0, 0);
    c.toBlob((b) => { if (b) setShot({ url: URL.createObjectURL(b), blob: b }); }, 'image/jpeg', 0.92);
  };
  const use = () => { if (shot) finish(new File([shot.blob], `camera-${Date.now()}.jpg`, { type: 'image/jpeg' })); };

  const frame: CSSProperties = { width: '100%', aspectRatio: '4 / 3', borderRadius: 14, overflow: 'hidden', marginTop: 14,
    background: '#000', display: 'grid', placeItems: 'center' };
  const media: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover', transform: facing === 'user' && !shot ? 'scaleX(-1)' : undefined };

  return (
    <div role="dialog" aria-modal="true" aria-label={title} data-camera
      style={{ position: 'fixed', inset: 0, zIndex: 3000, display: 'grid', placeItems: 'center', padding: 16,
        background: 'rgba(5,5,10,0.82)', backdropFilter: 'blur(6px)' }}>
      <div style={{ width: 'min(100%, 460px)', borderRadius: 20, padding: 18, background: 'var(--color-surface, #14141F)',
        border: '1px solid var(--color-border, rgba(255,255,255,0.1))', color: 'var(--color-text-primary, #fff)' }}>
        <p style={{ fontSize: 16, fontWeight: 700 }}>{title}</p>
        <p style={{ fontSize: 12.5, marginTop: 2, color: 'var(--color-text-muted, #8b8ba0)' }}>
          {shot ? 'Use this photo, or take it again' : 'Hold steady, then tap Take'}</p>
        <div style={frame}>
          {error ? <p style={{ padding: 18, fontSize: 13, textAlign: 'center', color: '#fff' }} data-camera-error>{error}</p>
            : shot ? <img src={shot.url} alt="The photo you took" style={media} />
            : <video ref={video} autoPlay playsInline muted style={media} aria-label="Camera preview" />}
        </div>
        <div style={{ display: 'flex', gap: 8, marginTop: 16 }}>
          <button type="button" style={btn} onClick={() => finish(null)}>Cancel</button>
          {shot ? <>
            <button type="button" style={btn} onClick={() => setShot(null)} data-camera-retake>Retake</button>
            <button type="button" style={primary} onClick={use} data-camera-use>Use photo</button>
          </> : <>
            {cams > 1 && <button type="button" style={btn} onClick={() => setFacing(facing === 'user' ? 'environment' : 'user')}>Flip</button>}
            <button type="button" style={primary} onClick={take} disabled={!stream || !!error} data-camera-take>Take</button>
          </>}
        </div>
      </div>
    </div>
  );
}
