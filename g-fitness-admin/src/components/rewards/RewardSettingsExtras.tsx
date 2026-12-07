import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ChevronRight } from 'lucide-react';
import { getGymApp, saveGymWords } from '../../lib/api/gymApp';
import { showToast } from '../../utils/toast';

/** The rest of Reward settings (owner, 2026-12-08): what the points are called (the same words as Your app,
 *  Words) and the settings that live on their own pages, one click away. */
export default function RewardSettingsExtras({ open, onEarning }: { open: boolean; onEarning: () => void }) {
  const navigate = useNavigate();
  const [saved, setSaved] = useState<{ points_name: string; points_name_short: string; welcome_message: string | null } | null | undefined>(undefined);
  const [name, setName] = useState('');
  const [short, setShort] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    let live = true;
    void getGymApp().then((a) => {
      if (!live) return;
      const w = a ? { points_name: a.points_name ?? '', points_name_short: a.points_name_short ?? '', welcome_message: a.welcome_message } : null;
      setSaved(w); setName(w?.points_name ?? ''); setShort(w?.points_name_short ?? '');
    });
    return () => { live = false; };
  }, [open]);
  const dirty = !!saved && (name !== saved.points_name || short !== saved.points_name_short);
  const save = async () => {
    if (!saved || !name.trim()) return;
    setBusy(true);
    try {
      // welcome_message is sent back unchanged: the same call saves it.
      await saveGymWords({ points_name: name.trim(), points_name_short: short.trim() || null, welcome_message: saved.welcome_message });
      setSaved({ ...saved, points_name: name.trim(), points_name_short: short.trim() });
      showToast('The points name is saved', 'success');
    } catch (e) { showToast(e instanceof Error ? e.message : 'That could not be saved', 'error'); }
    finally { setBusy(false); }
  };
  const go = (label: string, small: string, onClick: () => void, key: string) => (
    <button type="button" className="a-setting" style={{ width: '100%', textAlign: 'left', background: 'none', border: 0, borderTop: '1px solid var(--a-border)', cursor: 'pointer', font: 'inherit', color: 'inherit' }}
      onClick={onClick} data-rewards-go={key}>
      <div className="t"><b>{label}</b><small>{small}</small></div><ChevronRight size={16} style={{ color: 'var(--a-muted)' }} />
    </button>
  );
  return (
    <>
      <div style={{ marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--a-border)' }} data-points-words>
        <b style={{ fontSize: 13 }}>What your points are called</b>
        {saved === undefined ? <p className="a-sub">Loading…</p> : saved === null ? <p className="a-sub">The name could not be loaded: a connection problem.</p> : (
          <>
            <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 10, marginTop: 8 }}>
              <div className="a-fld"><label htmlFor="rw-pn">As a title</label>
                <input id="rw-pn" className="a-in" maxLength={30} value={name} placeholder="Points" onChange={(e) => setName(e.target.value)} /></div>
              <div className="a-fld"><label htmlFor="rw-ps">In the middle of a sentence</label>
                <input id="rw-ps" className="a-in" maxLength={30} value={short} placeholder="points" onChange={(e) => setShort(e.target.value)} /></div>
            </div>
            {dirty && <button type="button" className="a-btn violet sm" style={{ marginTop: 8 }} disabled={busy || !name.trim()} onClick={() => void save()} data-points-save>Save the name</button>}
          </>
        )}
      </div>
      <div style={{ marginTop: 14 }}>
        {go('How members earn', 'Points for each visit, workout and badge, on this page', onEarning, 'earning')}
        {go('Referral rewards', 'What the member and the friend each get, on Referrals', () => navigate('/referrals'), 'referrals')}
        {go('Earning and spending by plan', 'Which membership plans may earn and spend points, on Plans', () => navigate('/membership-plans'), 'plans')}
      </div>
    </>
  );
}
