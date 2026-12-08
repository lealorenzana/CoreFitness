import PageGuide from '../components/guides/PageGuide';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Plus, ExternalLink, Trash2, Eye, EyeOff, Search, Link2, Pencil, Play, Heart, Info, Upload, ImagePlus, Clapperboard, RefreshCw } from 'lucide-react';
import Modal from '../components/ui/Modal';
import ConfirmDialog from '../components/ui/ConfirmDialog';
import './attendance/att.css';
import { showToast } from '../utils/toast';
import { moduleOn, useGymModules } from '../hooks/useGymModules';
import {
  listReels, gymStorage, storageWords, bytesWords, REEL_MAX_BYTES, fetchReelCover, changeReelCover, postLinkReel, postUploadedReel, editReel, removeReel, reelFileProblem, REEL_VIDEO_TYPES,
  type Reel, type GymStorage,
} from '../lib/api/reels';
import { INSTAGRAM_CROP, reelLinkCover, reelLinkSource, reelEmbedUrl, reelOutsideWhy, REEL_SOURCE_WORDS, REEL_LINK_HINT } from '../lib/reelEmbed';
import SkelRows from '../components/ui/SkelRows';
import { getGymSettings, updateGymSettings } from '../lib/api/settings';
import { getGymContext } from '../lib/gymContext';

/**
 * Reels (0245) — short videos the gym puts up for its members: a pasted link
 * (YouTube, TikTok, Facebook, Instagram) or a small uploaded video. Built on
 * Resources' shape (a paste box, chips, a grid that scrolls inside its card).
 *
 * The owner changes any reel; the front desk and coaches only their own — the
 * feed says which on each row (`canManage`), and the buttons follow it. The
 * database is the rule; a refusal there is shown word for word.
 *
 * A link that cannot play inside the app (a short share link hides the video's
 * id) says so on its tile, so nobody posts one expecting it to play on Today.
 */

type Filter = 'all' | 'links' | 'uploads' | 'hidden';
type Mode = 'link' | 'upload';
interface AddForm { mode: Mode; url: string; title: string; caption: string; cover: File | null; file: File | null; hidden: boolean }
const emptyAdd: AddForm = { mode: 'link', url: '', title: '', caption: '', cover: null, file: null, hidden: false };

const day = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
};
const megabytes = (bytes: number) => `${(bytes / 1048576).toFixed(1)} MB`;

/**
 * The picture before it plays. No cover (or one that will not load): an uploaded video shows its own first frame,
 * a link a solid tile naming the source; never a broken image.
 * Width is set on purpose: the tile lines its children up at the start, which left this box 0 wide (owner, 2026-12-08).
 */
function Cover({ r, height }: { r: Pick<Reel, 'cover' | 'source' | 'url'>; height?: number }) {
  const [broken, setBroken] = useState(false);
  const shown = !!r.cover && !broken;
  const frame = !shown && r.source === 'upload' && !!r.url;
  return (
    <div className="on-fill" data-reel-cover={shown ? 'image' : frame ? 'frame' : 'plain'}
      style={{ ...(height ? { height } : { aspectRatio: '9 / 14' }), width: '100%', alignSelf: 'stretch', flex: 'none', borderRadius: 12, position: 'relative', overflow: 'hidden',
        display: 'grid', placeItems: 'center', background: 'var(--fill-primary, var(--color-primary))', color: '#FFFFFF' }}>
      {shown
        ? <img src={r.cover as string} alt="" loading="lazy" onError={() => setBroken(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        : frame
          ? <video src={`${r.url}#t=0.5`} preload="metadata" muted playsInline aria-hidden style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          : <span style={{ display: 'grid', justifyItems: 'center', gap: 6, fontSize: 12, fontWeight: 700 }}><Play size={30} />{REEL_SOURCE_WORDS[r.source]}</span>}
      {(shown || frame) && <span aria-hidden style={{ position: 'absolute', width: 38, height: 38, borderRadius: 999, display: 'grid', placeItems: 'center',
        background: 'rgb(0 0 0 / 0.45)', backdropFilter: 'blur(4px)' }}><Play size={17} fill="#fff" /></span>}
    </div>
  );
}

/** Used against the plan as a bar (owner, 2026-12-08). A plan with no limit shows the words alone: there is no fraction to draw. */
function StorageBar({ s, onOpen }: { s: GymStorage; onOpen: () => void }) {
  const frac = s.limitBytes ? Math.min(1, s.usedBytes / s.limitBytes) : null;
  const high = frac !== null && frac >= 0.85;
  return (
    <button type="button" onClick={onOpen} data-reel-storage data-tip="Your plan's storage. Click for the details."
      style={{ display: 'grid', gap: 5, minWidth: 210, padding: '7px 12px', border: '1px solid var(--a-border)', borderRadius: 10, textAlign: 'left', cursor: 'pointer', background: 'transparent', color: 'inherit' }}>
      <span style={{ display: 'flex', gap: 8, alignItems: 'baseline', fontSize: 12 }}>
        {/* Named by the plan, so the number reads as that plan's, never a fixed figure (owner, 2026-12-08). */}
        <b style={{ fontWeight: 600 }} data-reel-storage-plan>{s.planName ? `${s.planName} storage` : 'Storage'}</b>
        <span style={{ marginLeft: 'auto', color: 'var(--a-text2)' }} className="tabular-nums">{storageWords(s)}{frac !== null ? ` · ${frac < 0.01 && s.usedBytes > 0 ? 'under 1' : Math.round(frac * 100)}%` : ''}</span>
      </span>
      {frac !== null && (
        <span style={{ height: 6, borderRadius: 999, background: 'rgb(var(--hair-rgb, 255 255 255) / 0.1)', overflow: 'hidden' }} role="meter"
          aria-label="Storage used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(frac * 100)} data-reel-storage-bar>
          <span style={{ display: 'block', height: '100%', borderRadius: 999, width: `${Math.max(frac * 100, s.usedBytes > 0 ? 2 : 0)}%`,
            background: high ? 'var(--color-secondary)' : 'var(--color-primary)' }} />
        </span>
      )}
    </button>
  );
}

/** What the bar stands for, from the same three numbers: the plan, what is used, what is left, and what counts. */
function StorageDetails({ s }: { s: GymStorage }) {
  const left = s.limitBytes === null ? null : Math.max(0, s.limitBytes - s.usedBytes);
  const frac = s.limitBytes ? Math.min(1, s.usedBytes / s.limitBytes) : null;
  const row = (k: string, v: string) => (
    <div className="flex justify-between gap-4 py-2.5 text-[13px]" style={{ borderBottom: '1px solid rgb(var(--hair-rgb, 255 255 255) / 0.08)' }}>
      <span style={{ color: 'var(--color-text-secondary)' }}>{k}</span><b className="tabular-nums text-white" style={{ fontWeight: 600 }}>{v}</b></div>
  );
  return (
    <div data-reel-storage-details>
      {frac !== null && (
        <div className="mb-4">
          <div className="flex justify-between text-[12.5px] mb-2" style={{ color: 'var(--color-text-secondary)' }}><span>{storageWords(s)}</span><span>{Math.round(frac * 100)}%</span></div>
          <span className="block h-2 rounded-full overflow-hidden" style={{ background: 'rgb(var(--hair-rgb, 255 255 255) / 0.1)' }}>
            <span className="block h-full rounded-full" style={{ width: `${Math.max(frac * 100, s.usedBytes > 0 ? 1 : 0)}%`, background: frac >= 0.85 ? 'var(--color-secondary)' : 'var(--color-primary)' }} /></span>
        </div>
      )}
      {row('Your Core Fitness plan', s.planName ?? 'Not set')}
      {row('Included storage', s.limitBytes === null ? 'No limit' : bytesWords(s.limitBytes))}
      {row('Used', bytesWords(s.usedBytes))}
      {left !== null && row('Left', bytesWords(left))}
      {left !== null && row('Room for, at most', `${Math.floor(left / REEL_MAX_BYTES).toLocaleString('en-PH')} more videos of 15 MB`)}
      <p className="text-[12.5px] mt-4 leading-relaxed" style={{ color: 'var(--color-text-muted)' }}>
        It counts every file your gym uploads: reel videos and their covers, photos sent in chat, and pictures for the app. Links to YouTube, TikTok, Facebook or Instagram use none.
        Removing a reel you uploaded frees its space. Hiding it does not.</p>
      <Link to="/subscription" className="inline-flex items-center gap-1.5 mt-3 text-[13px] font-semibold" style={{ color: 'var(--a-p300, var(--color-primary-300))' }} data-reel-storage-plan-link>
        More storage comes with a bigger plan: Your plan<ExternalLink size={13} /></Link>
    </div>
  );
}

export default function Reels() {
  const on = moduleOn(useGymModules(), 'reels');
  const [rows, setRows] = useState<Reel[]>([]);
  /** "120 MB of 2 GB" — the gym's uploads against its plan (0247). Null until read, or unreadable. */
  const [store, setStore] = useState<GymStorage | null>(null);
  const storage = store ? storageWords(store) : null;
  const [storageOpen, setStorageOpen] = useState(false);
  const triedCovers = useRef(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState<string | null>(null);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [paste, setPaste] = useState('');
  const [adding, setAdding] = useState<AddForm | null>(null);
  const [linkError, setLinkError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState<{ id: string; title: string; caption: string; hidden: boolean; cover: File | null; hasCover: boolean } | null>(null);
  const editCoverInput = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<Reel | null>(null);
  const [toDelete, setToDelete] = useState<Reel | null>(null);
  const videoInput = useRef<HTMLInputElement>(null);
  const coverInput = useRef<HTMLInputElement>(null);
  /** 0269: whether coaches post reels. Null for the desk, or before 0269: the switch is the owner's alone. */
  const [coachesPost, setCoachesPost] = useState<boolean | null>(null);
  useEffect(() => {
    void (async () => {
      const [ctx, s] = await Promise.all([getGymContext(), getGymSettings().catch(() => null)]);
      if (ctx?.role === 'admin' && typeof s?.coaches_post_reels === 'boolean') setCoachesPost(s.coaches_post_reels);
    })();
  }, []);
  const flipCoaches = async () => {
    if (coachesPost === null) return;
    const next = !coachesPost;
    try {
      await updateGymSettings({ coaches_post_reels: next });
      setCoachesPost(next);
      showToast(next ? 'Coaches can post reels' : 'Coaches can no longer post reels', 'success');
    } catch (err) { showToast(err instanceof Error ? err.message : 'That could not be saved', 'error'); }
  };

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // The storage is a label: failing to read it must not hide the reels.
      const [list, store] = await Promise.all([listReels(), gymStorage().catch(() => null)]);
      setRows(list); setStore(store); setFailed(null);
      // Link reels posted without a picture get the link's own, once a visit, quietly (0247).
      if (!triedCovers.current && list.some((r) => r.canManage && !r.cover && r.source !== 'upload' && r.source !== 'youtube')) {
        triedCovers.current = true;
        void (async () => {
          let got = false;
          for (const r of list) got = (await fetchReelCover(r)) || got;
          if (got) setRows(await listReels());
        })();
      }
    } catch (err) {
      setFailed(err instanceof Error ? err.message : 'The reels could not be read.');
    } finally {
      setLoading(false);
    }
  }, []);
  useEffect(() => { if (on) void (async () => { await load(); })(); }, [load, on]);

  const links = rows.filter((r) => r.source !== 'upload').length;
  const uploads = rows.length - links;
  const hidden = rows.filter((r) => r.hidden).length;
  const visible = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows
      .filter((r) => (filter === 'all' ? true : filter === 'hidden' ? r.hidden : filter === 'uploads' ? r.source === 'upload' : r.source !== 'upload'))
      .filter((r) => !q || [r.title, r.author].some((x) => x.toLowerCase().includes(q)));
  }, [rows, search, filter]);

  const openAdd = (url = '') => { setLinkError(false); setAdding({ ...emptyAdd, url }); };
  const handlePaste = () => {
    const url = paste.trim();
    if (!url) return;
    openAdd(url);
    setPaste('');
  };
  const setAdd = (p: Partial<AddForm>) => setAdding((a) => (a ? { ...a, ...p } : a));
  const fileProblem = adding?.file ? reelFileProblem(adding.file) : null;
  // The Add window's preview: the chosen picture, else the link's own (YouTube), else the uploaded video's first frame.
  const addCoverFile = adding?.cover ?? null;
  const addVideoFile = adding?.mode === 'upload' ? adding.file : null;
  const addCoverUrl = useMemo(() => (addCoverFile ? URL.createObjectURL(addCoverFile) : null), [addCoverFile]);
  const addVideo = useMemo(() => (addVideoFile ? URL.createObjectURL(addVideoFile) : null), [addVideoFile]);
  useEffect(() => () => { if (addCoverUrl) URL.revokeObjectURL(addCoverUrl); }, [addCoverUrl]);
  useEffect(() => () => { if (addVideo) URL.revokeObjectURL(addVideo); }, [addVideo]);
  const addSource = !adding ? null : adding.mode === 'upload' ? (adding.file ? 'upload' as const : null) : reelLinkSource(adding.url);
  const addCover = addCoverUrl ?? (adding?.mode === 'link' && addSource ? reelLinkCover(adding.url) : null);

  const post = async () => {
    if (!adding) return;
    const title = adding.title.trim();
    const caption = adding.caption.trim();
    if (adding.mode === 'link') {
      if (!reelLinkSource(adding.url)) { setLinkError(true); showToast(REEL_LINK_HINT, 'error'); return; }
    } else if (!adding.file) { showToast('Choose a video first', 'error'); return; }
    else if (fileProblem) { showToast(fileProblem, 'error'); return; }
    if (!title) { showToast('Give the reel a title', 'error'); return; }
    setBusy(true);
    try {
      const id = adding.mode === 'link'
        ? await postLinkReel({ title, caption, url: adding.url.trim(), cover: adding.cover })
        : await postUploadedReel({ title, caption, file: adding.file as File, cover: adding.cover });
      // Posted hidden: the database takes every reel shown, so it is hidden straight after, before any member reads the feed again.
      if (adding.hidden) await editReel(id, { title, caption, hidden: true });
      showToast(adding.hidden ? 'Saved hidden: show it when it is ready' : 'Posted: members see it on Today and in More', 'success');
      setAdding(null);
      await load();
    } catch (err) {
      // The database's refusals are written for people (the upload limit, a link it does not take): say them as they are.
      showToast(err instanceof Error ? err.message : 'Could not post that reel', 'error');
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    if (!editing.title.trim()) { showToast('Give the reel a title', 'error'); return; }
    setBusy(true);
    try {
      await editReel(editing.id, { title: editing.title.trim(), caption: editing.caption.trim(), hidden: editing.hidden });
      if (editing.cover) await changeReelCover(editing.id, editing.cover);
      showToast('Saved', 'success');
      setEditing(null);
      await load();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Could not save that reel', 'error');
    } finally {
      setBusy(false);
    }
  };
  const toggleHidden = async (r: Reel) => {
    try { await editReel(r.id, { title: r.title, caption: r.caption ?? '', hidden: !r.hidden }); await load(); }
    catch (err) { showToast(err instanceof Error ? err.message : 'Could not update that reel', 'error'); }
  };
  const handleDelete = async () => {
    if (!toDelete) return;
    try { await removeReel(toDelete.id); showToast('Reel removed', 'success'); setToDelete(null); await load(); }
    catch (err) { showToast(err instanceof Error ? err.message : 'Could not remove that reel', 'error'); }
  };

  const fld = 'w-full rounded-xl px-3 py-2.5 text-white text-sm outline-none';
  const fldStyle = { background: 'var(--color-bg)', border: '1px solid var(--color-border)' };
  const lbl = { color: 'var(--color-text-secondary)' };
  const muted = { color: 'var(--color-text-muted)' };
  const previewEmbed = preview && preview.source !== 'upload' ? reelEmbedUrl(preview.url) : null;

  if (!on) {
    return (
      <div className="att" data-reels>
        <div className="a-head"><div className="min-w-0"><h1>Reels</h1><p>Short videos your gym posts for its members</p></div></div>
        <div className="a-card" style={{ flex: 1 }} data-reels-off>
          <p style={{ display: 'flex', gap: 8, alignItems: 'center', color: 'var(--a-text2)' }}><Clapperboard size={16} />
            <span>Reels are switched off. Turn them on in <Link to="/gym-app?tab=runs" style={{ color: 'var(--a-p300)', fontWeight: 600, textDecoration: 'underline' }}>Your app → What you run</Link>.</span></p>
        </div>
      </div>
    );
  }

  return (
    <div className="att" data-reels>
      <div className="a-head">
        <div className="min-w-0"><h1>Reels</h1><p>Short videos your gym posts for its members: a link from YouTube, TikTok, Facebook or Instagram, or a small video of your own</p></div>
        <PageGuide id="reels" />
        <button type="button" className="a-btn violet" style={{ marginLeft: 'auto' }} onClick={() => openAdd()} data-add-reel><Plus size={15} />Add a reel</button>
      </div>
      <div style={{ display: 'flex', gap: 8, alignItems: 'center', flex: 'none', flexWrap: 'wrap' }}>
        <label className="a-input big" style={{ flex: 1, maxWidth: 560, padding: '10px 14px', fontSize: 13 }}><Link2 size={15} />
          <input value={paste} onChange={(e) => setPaste(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handlePaste(); } }}
            placeholder="Paste a YouTube, TikTok, Facebook or Instagram link, then press Enter" aria-label="Paste a link" /></label>
        <button type="button" className={`a-chip ${filter === 'all' ? 'v' : ''}`} onClick={() => setFilter('all')} data-chip="all">All <em>{rows.length}</em></button>
        <button type="button" className={`a-chip ${filter === 'links' ? 'v' : ''}`} onClick={() => setFilter('links')} data-chip="links">Links <em>{links}</em></button>
        <button type="button" className={`a-chip ${filter === 'uploads' ? 'v' : ''}`} onClick={() => setFilter('uploads')} data-chip="uploads">Uploads <em>{uploads}</em></button>
        <button type="button" className={`a-chip ${filter === 'hidden' ? 'v' : ''}`} onClick={() => setFilter('hidden')} data-chip="hidden">Hidden <em>{hidden}</em></button>
        {coachesPost !== null && (
          <button type="button" role="switch" aria-checked={coachesPost} className={`a-chip ${coachesPost ? 'on' : ''}`} onClick={() => void flipCoaches()} data-coaches-post-reels
            data-tip="Off: only you and the front desk post. Coaches still edit or remove reels they already posted.">
            Coaches post reels <em>{coachesPost ? 'On' : 'Off'}</em></button>
        )}
        {store && <StorageBar s={store} onOpen={() => setStorageOpen(true)} />}
        <label className="a-input" style={{ padding: '7px 11px', fontSize: 12, width: 190, marginLeft: 'auto' }}><Search size={14} />
          <input type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search title or who posted…" aria-label="Search reels" /></label>
      </div>

      <div className="a-card" style={{ flex: 1 }} data-reel-grid>
        <div className="a-scroll grow">
          {loading && rows.length === 0 ? <SkelRows label="Loading the reels…" data-reels-loading />
          : failed ? (
            <div data-reels-failed style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start', padding: '10px 0' }}>
              <b>The reels did not load.</b>
              <p className="a-sub">{failed} Nothing was changed: this is not an empty list.</p>
              <button type="button" className="a-btn sm" onClick={() => void load()}><RefreshCw size={13} />Try again</button>
            </div>
          ) : rows.length === 0 ? (
            <div data-reels-empty style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start', padding: '10px 0', maxWidth: 520 }}>
              <b style={{ display: 'flex', gap: 8, alignItems: 'center' }}><Clapperboard size={16} />No reels yet</b>
              <p className="a-sub" style={{ lineHeight: 1.5 }}>A reel is a short video for your members: a tip, a class highlight, a hello from a coach. Paste a link or upload a small video
                (up to 15 MB each, kept within your plan's storage; links use none). Members see reels on Today and in More, and can give each a heart.</p>
              <button type="button" className="a-btn violet" onClick={() => openAdd()}><Plus size={14} />Add a reel</button>
            </div>
          ) : visible.length === 0 ? (
            <p className="a-sub" style={{ padding: '10px 0' }}>Nothing matches{search ? ` “${search}”` : ''}: {rows.length} reel{rows.length === 1 ? '' : 's'} in all.</p>
          ) : (
            <div className="a-grid" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(190px, 1fr))', gap: 12 }}>
              {visible.map((r) => {
                const noEmbed = r.source !== 'upload' && !reelEmbedUrl(r.url);
                return (
                  <div key={r.id} className="a-tile" style={{ opacity: r.hidden ? 0.6 : 1 }} data-reel={r.title}>
                    <Cover r={r} />
                    <div style={{ display: 'flex', gap: 5, alignItems: 'center', flexWrap: 'wrap' }}>
                      <span className="a-pill v" data-reel-source>{REEL_SOURCE_WORDS[r.source]}</span>
                      {r.hidden && <span className="a-pill" data-reel-hidden>hidden</span>}
                      <span style={{ marginLeft: 'auto', display: 'inline-flex', gap: 4, alignItems: 'center', fontSize: 11, fontWeight: 600, color: r.likes ? 'var(--a-p300)' : 'var(--a-muted)' }}
                        aria-label={`${r.likes} like${r.likes === 1 ? '' : 's'}`} data-reel-likes><Heart size={12} />{r.likes}</span>
                    </div>
                    <b data-reel-title style={{ overflowWrap: 'anywhere' }}>{r.title}</b>
                    {r.caption && <small style={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.caption}</small>}
                    <small>{r.author ? `by ${r.author} · ` : ''}{day(r.createdAt)}</small>
                    {noEmbed && <small data-reel-opens style={{ color: 'var(--a-a300)', display: 'flex', gap: 4, alignItems: 'center' }}><ExternalLink size={10} />Opens in {REEL_SOURCE_WORDS[r.source]}</small>}
                    <div style={{ display: 'flex', gap: 6, marginTop: 'auto', alignItems: 'center' }}>
                      <button type="button" className="a-btn ghost sm" onClick={() => setPreview(r)} aria-label={`Preview ${r.title}`}><Play size={13} /></button>
                      {r.canManage && <>
                        <button type="button" className="a-btn ghost sm" onClick={() => setEditing({ id: r.id, title: r.title, caption: r.caption ?? '', hidden: r.hidden, cover: null, hasCover: !!r.cover })} aria-label={`Edit ${r.title}`}><Pencil size={13} /></button>
                        <button type="button" className="a-btn ghost sm" onClick={() => void toggleHidden(r)} aria-label={`${r.hidden ? 'Show' : 'Hide'} ${r.title}`}>{r.hidden ? <Eye size={13} /> : <EyeOff size={13} />}</button>
                        <button type="button" className="a-btn ghost sm" style={{ marginLeft: 'auto' }} onClick={() => setToDelete(r)} aria-label={`Remove ${r.title}`}><Trash2 size={13} /></button>
                      </>}
                    </div>
                  </div>
                );
              })}
              <button type="button" className="a-tile" style={{ borderStyle: 'dashed', alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: 200 }} onClick={() => openAdd()}>
                <Plus size={22} /><b>Add a reel</b><small>a link or a small video</small>
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Add (owner, 2026-12-08): the form on the left, what members will see on the right, the cover for uploads too, and post hidden. */}
      <Modal isOpen={!!adding} onClose={() => { if (!busy) setAdding(null); }} title="Add a reel"
        subtitle="Members see it on Today and in More." size="lg"
        footer={<>
          <button type="button" className="px-4 py-2 rounded-lg text-[13px] disabled:opacity-50" style={lbl} disabled={busy} onClick={() => setAdding(null)}>Cancel</button>
          <button type="button" className="px-4 py-2 rounded-lg text-[13px] font-semibold text-white on-fill disabled:opacity-50" style={{ background: 'var(--fill-primary, var(--color-primary))' }}
            disabled={busy} onClick={() => void post()} data-post-reel>
            {busy ? (adding?.mode === 'upload' ? 'Uploading…' : 'Posting…') : adding?.hidden ? 'Save it hidden' : 'Post the reel'}</button>
        </>}>
        {adding && (
          <div className="grid gap-7" style={{ gridTemplateColumns: 'minmax(0, 1fr) 230px' }} data-add-reel-form>
            <div className="space-y-5">
              <div role="tablist" aria-label="Kind of reel" style={{ display: 'flex', gap: 6 }}>
                {([['link', 'Paste a link', Link2], ['upload', 'Upload a video', Upload]] as const).map(([k, words, Icon]) => {
                  const chosen = adding.mode === k;
                  return (
                    <button key={k} type="button" role="tab" aria-selected={chosen} disabled={busy} onClick={() => { setLinkError(false); setAdd({ mode: k }); }} data-reel-mode={k}
                      className={`px-3 py-2 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50 ${chosen ? 'text-white on-fill' : ''}`}
                      style={chosen ? { background: 'var(--fill-primary, var(--color-primary))', border: '1px solid transparent' } : { ...lbl, background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}>
                      <Icon size={14} />{words}</button>
                  );
                })}
              </div>

              {adding.mode === 'link' ? (
                <div>
                  <label className="block text-[12px]" style={lbl}>Link
                    <input className={`${fld} mt-1.5`} style={fldStyle} type="url" value={adding.url} placeholder="https://…" aria-label="Link" aria-invalid={linkError}
                      onChange={(e) => { setLinkError(false); setAdd({ url: e.target.value }); }} /></label>
                  {linkError && <p role="alert" data-reel-link-error className="text-[12px] mt-2" style={{ color: 'var(--a-a300, var(--color-warning))' }}>That link cannot be a reel. {REEL_LINK_HINT} (it starts with https://).</p>}
                  {!linkError && adding.url.trim() && reelLinkSource(adding.url) && !reelEmbedUrl(adding.url) && (
                    <p className="text-[12px] flex gap-1.5 mt-2" style={muted} data-reel-outside-hint><Info size={13} className="flex-none mt-0.5" />{reelOutsideWhy(adding.url) === 'photo'
                      ? 'This is a photo post, not a video, so members see its first picture and swipe through the rest in TikTok.'
                      : reelLinkSource(adding.url) === 'facebook'
                        ? 'Facebook keeps share links in its own app. To play it here, open the reel on Facebook, tap ⋯ → Copy link on the reel itself (facebook.com/reel/…) and paste that. Add a cover picture below either way: Facebook gives none.'
                        : `This is a short share link, so it opens in ${REEL_SOURCE_WORDS[reelLinkSource(adding.url)!]} instead of playing inside the app. The full link from the video's own page plays inside.`}</p>
                  )}
                </div>
              ) : (
                <div>
                  <input ref={videoInput} type="file" accept={REEL_VIDEO_TYPES.join(',')} hidden aria-label="Video file" data-reel-file
                    onChange={(e) => { setAdd({ file: e.target.files?.[0] ?? null }); e.target.value = ''; }} />
                  <button type="button" disabled={busy} onClick={() => videoInput.current?.click()} className="px-3 py-2 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    style={{ ...lbl, background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}><Upload size={14} />{adding.file ? 'Choose another video' : 'Choose a video'}</button>
                  {adding.file && <p className="text-[12px] mt-2" style={lbl} data-reel-file-name>{adding.file.name} · {megabytes(adding.file.size)}</p>}
                  {fileProblem && <p role="alert" data-reel-file-problem className="text-[12px] mt-1" style={{ color: 'var(--a-a300, var(--color-warning))' }}>{fileProblem}</p>}
                  <p className="text-[12px] mt-2 flex gap-1.5" style={muted}><Info size={13} className="flex-none mt-0.5" />MP4, MOV or WebM, up to 15 MB{storage ? `: your gym has used ${storage} of storage` : ''}. Without a cover picture, the start of the video is the cover.</p>
                </div>
              )}

              <label className="block text-[12px]" style={lbl}>
                <span className="flex items-baseline">Title <span style={muted}>&nbsp;· what members read</span><span className="ml-auto tabular-nums" style={muted} data-title-count>{adding.title.length}/80</span></span>
                <input className={`${fld} mt-1.5`} style={fldStyle} value={adding.title} maxLength={80} placeholder="e.g. Three stretches before you lift" aria-label="Title" onChange={(e) => setAdd({ title: e.target.value })} /></label>
              <label className="block text-[12px]" style={lbl}>
                <span className="flex items-baseline">Caption <span style={muted}>&nbsp;· optional</span><span className="ml-auto tabular-nums" style={muted}>{adding.caption.length}/300</span></span>
                <textarea className={`${fld} mt-1.5`} style={fldStyle} rows={3} value={adding.caption} maxLength={300} placeholder="A line or two under the title" aria-label="Caption" onChange={(e) => setAdd({ caption: e.target.value })} /></label>

              <div data-add-cover>
                <span className="block text-[12px]" style={lbl}>Cover picture <span style={muted}>· optional</span></span>
                <input ref={coverInput} type="file" accept="image/*" hidden aria-label="Cover picture"
                  onChange={(e) => { setAdd({ cover: e.target.files?.[0] ?? null }); e.target.value = ''; }} />
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6, flexWrap: 'wrap' }}>
                  <button type="button" disabled={busy} onClick={() => coverInput.current?.click()} className="px-3 py-2 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                    style={{ ...lbl, background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}><ImagePlus size={14} />{adding.cover ? 'Choose another picture' : 'Choose a picture'}</button>
                  {adding.cover && <>
                    <span className="text-[12px]" style={lbl}>{adding.cover.name}</span>
                    <button type="button" disabled={busy} className="text-[12px] underline disabled:opacity-50" style={muted} onClick={() => setAdd({ cover: null })}>Take it off</button>
                  </>}
                </div>
                <p className="text-[12px] mt-2 flex gap-1.5" style={muted}><Info size={13} className="flex-none mt-0.5" />{adding.mode === 'upload'
                  ? 'Pick a picture if the first moment of the video is not a good one.'
                  : 'YouTube gives its own cover, and TikTok, Instagram and most Facebook reels are looked up. Add one if the preview stays plain.'}</p>
              </div>

              <label className="flex items-start gap-2.5 text-[13px] cursor-pointer" style={lbl} data-add-hidden>
                <input type="checkbox" checked={adding.hidden} disabled={busy} onChange={(e) => setAdd({ hidden: e.target.checked })} style={{ marginTop: 3 }} />
                <span>Keep it hidden for now<br /><span className="text-[12px]" style={muted}>It stays here, out of the member app, until you show it with the eye button.</span></span>
              </label>
            </div>

            {/* What members will see: the same cover the tile uses, title and caption under it. */}
            <aside className="space-y-2" data-add-preview>
              <span className="block text-[12px] font-semibold" style={lbl}>What members see</span>
              <div style={{ width: '100%', opacity: adding.hidden ? 0.55 : 1 }}>
                {addSource
                  ? <Cover key={`${addSource}|${addCover ?? ''}|${addVideo ?? ''}`} r={{ source: addSource, cover: addCover, url: addVideo ?? '' }} />
                  : <div className="grid place-items-center text-center text-[12px] px-4" style={{ aspectRatio: '9 / 14', borderRadius: 12, border: '1px dashed var(--color-border)', ...muted }}>
                      {adding.mode === 'link' ? 'Paste a link to see its cover here' : 'Choose a video to see it here'}</div>}
              </div>
              <b className="block text-[13px] text-white" style={{ overflowWrap: 'anywhere' }}>{adding.title.trim() || 'Your title'}</b>
              {adding.caption.trim() && <p className="text-[12px]" style={{ ...muted, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{adding.caption}</p>}
              <p className="text-[12px]" style={muted}>{adding.hidden ? 'Hidden: members do not see it yet' : 'On Today and in More, with a heart'}</p>
            </aside>
          </div>
        )}
      </Modal>

      {/* Edit */}
      <Modal isOpen={!!editing} onClose={() => { if (!busy) setEditing(null); }} title="Edit reel" subtitle="The video itself stays as posted." size="md"
        footer={<>
          <button type="button" className="px-4 py-2 rounded-lg text-[13px]" style={lbl} onClick={() => setEditing(null)}>Cancel</button>
          <button type="button" className="px-4 py-2 rounded-lg text-[13px] font-semibold text-white on-fill disabled:opacity-50" style={{ background: 'var(--fill-primary, var(--color-primary))' }}
            disabled={busy} onClick={() => void saveEdit()} data-save-reel>{busy ? 'Saving…' : 'Save'}</button>
        </>}>
        {editing && (
          <div className="space-y-3">
            <label className="block text-[12px]" style={lbl}>Title
              <input className={fld} style={fldStyle} value={editing.title} maxLength={80} aria-label="Title" onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
            <label className="block text-[12px]" style={lbl}>Caption <span style={muted}>· optional</span>
              <textarea className={fld} style={fldStyle} rows={3} value={editing.caption} maxLength={300} aria-label="Caption" onChange={(e) => setEditing({ ...editing, caption: e.target.value })} /></label>
            <label className="flex items-start gap-2 text-[13px]" style={lbl}>
              <input type="checkbox" checked={editing.hidden} onChange={(e) => setEditing({ ...editing, hidden: e.target.checked })} style={{ marginTop: 3 }} />
              <span>Hidden from members<br /><span className="text-[12px]" style={muted}>It stays here with its likes, and comes back when you show it again.</span></span>
            </label>
            <div className="text-[12px]" style={lbl} data-edit-cover>Cover picture
              <div className="flex items-center gap-2 mt-1 flex-wrap">
                <input ref={editCoverInput} type="file" accept="image/*" hidden aria-label="New cover picture"
                  onChange={(e) => { const f = e.target.files?.[0] ?? null; setEditing((x) => (x ? { ...x, cover: f } : x)); e.target.value = ''; }} />
                <button type="button" disabled={busy} onClick={() => editCoverInput.current?.click()} className="px-3 py-2 rounded-lg text-[12.5px] font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                  style={{ ...lbl, background: 'var(--color-bg)', border: '1px solid var(--color-border)' }}><ImagePlus size={14} />{editing.hasCover || editing.cover ? 'Change the picture' : 'Add a picture'}</button>
                {editing.cover && <span className="text-[12px]" style={lbl}>{editing.cover.name}</span>}
              </div>
              <span className="block text-[12px] mt-1" style={muted}>Shown before it plays: and for a reel that opens in its own app, it is what members see.</span>
            </div>
          </div>
        )}
      </Modal>

      {/* Preview */}
      <Modal isOpen={!!preview} onClose={() => setPreview(null)} title={preview?.title ?? 'Preview'} subtitle={preview ? REEL_SOURCE_WORDS[preview.source] : undefined} size="sm" hideFooter>
        {preview && (
          <div data-reel-preview style={{ display: 'grid', justifyItems: 'center', gap: 10 }}>
            {preview.source !== 'upload' && previewEmbed && (
              <p className="text-[12px]" style={{ ...muted, textAlign: 'center', order: 2 }} data-reel-preview-out>
                Not playing? {REEL_SOURCE_WORDS[preview.source]} sometimes refuses a computer that has opened many videos.{' '}
                <a href={preview.url} target="_blank" rel="noopener noreferrer" style={{ color: 'var(--a-p300)', fontWeight: 600 }}>Open in {REEL_SOURCE_WORDS[preview.source]}</a>
              </p>
            )}
            {preview.source === 'upload' ? (
              <video src={preview.url} poster={preview.cover ?? undefined} controls playsInline
                style={{ width: 320, maxWidth: '100%', aspectRatio: '9 / 16', maxHeight: '62vh', borderRadius: 12, background: '#000', objectFit: 'contain' }} />
            ) : previewEmbed && preview.source === 'instagram' ? (
              // Instagram's own header and likes are cropped away, as on the phone (reelEmbed.ts).
              <div data-reel-crop style={{ position: 'relative', width: 320, maxWidth: '100%', aspectRatio: `1 / ${INSTAGRAM_CROP.ratio}`, overflow: 'hidden', borderRadius: 12, background: '#000' }}>
                <iframe src={previewEmbed} title={preview.title} scrolling="no" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                  style={{ position: 'absolute', left: 0, top: -INSTAGRAM_CROP.header, width: '100%', height: `calc(100% + ${INSTAGRAM_CROP.header + INSTAGRAM_CROP.below}px)`, border: 0 }} />
              </div>
            ) : previewEmbed ? (
              <iframe src={previewEmbed} title={preview.title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
                style={{ width: 320, maxWidth: '100%', aspectRatio: '9 / 16', maxHeight: '62vh', border: 0, borderRadius: 12, background: '#000' }} />
            ) : (
              <>
                <div style={{ width: 240, maxWidth: '100%' }}><Cover r={preview} /></div>
                <p className="text-[12px]" style={{ ...muted, textAlign: 'center' }}>{reelOutsideWhy(preview.url) === 'photo' ? 'A photo post, not a video: members see this picture and swipe through the rest in TikTok.' : `${REEL_SOURCE_WORDS[preview.source]} keeps this one in its own app. Members see this picture and the same button.`}</p>
                <a href={preview.url} target="_blank" rel="noopener noreferrer" data-reel-open
                  className="px-4 py-2 rounded-lg text-[13px] font-semibold text-white on-fill inline-flex items-center gap-1.5" style={{ background: 'var(--fill-primary, var(--color-primary))' }}>
                  <ExternalLink size={14} />Open in {REEL_SOURCE_WORDS[preview.source]}</a>
              </>
            )}
          </div>
        )}
      </Modal>

      <Modal isOpen={storageOpen && !!store} onClose={() => setStorageOpen(false)} title="Storage" subtitle={store?.planName ? `What your ${store.planName} plan includes` : 'What your plan includes'} size="sm" hideFooter>
        {store && <StorageDetails s={store} />}
      </Modal>

      <ConfirmDialog isOpen={!!toDelete} onClose={() => setToDelete(null)} onConfirm={() => void handleDelete()} title="Remove reel"
        message={`Remove "${toDelete?.title}"? ${toDelete?.likes ? `Its ${toDelete.likes} like${toDelete.likes === 1 ? ' goes' : 's go'} with it` : 'Any likes go with it'}${toDelete?.source === 'upload' ? ', and the video file is deleted' : ''}. If you only want it out of the member app for now, Hide keeps it: and its likes: and brings it back with one click.`}
        confirmText="Remove" type="danger" />
    </div>
  );
}
