import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { SignOut } from '@phosphor-icons/react';
import { Building2 } from 'lucide-react';
import { Page, PageTitle } from '../components/ui/page';
import { LineRow, NocButton, StatusPill } from '../components/ui/noc';
import EmptyState from '../components/ui/EmptyState';
import { RecordHead, RecordSection } from '../components/account/record';
import GymSwitch, { type SwitchTarget } from '../components/gyms/GymSwitch';
import {
  getGymContext, homeFor, myGyms, switchGym, type MyGym,
} from '../lib/gymContext';
import { logout } from '../utils/auth';
import { useGymApp } from '../hooks/useGymApp';
import { word } from '../lib/gymApp';
import GymMark from '../components/ui/GymMark';
import { rampFor } from '../lib/gymTheme';
import { errorMessage } from '../utils/errorMessage';
import { toast } from '../components/ui/Toast';
import './sessions.css';
import './account-settings.css';
import './choose-gym.css';

/**
 * Your gyms: which gym am I using, and switching to another (owner, 2026-12-05: one page, the switch used to live
 * at /switch-gym, which now redirects here). Shown at sign-in to someone in more than one gym, and any time from
 * More → Gyms. Back returns to the gym you are in; Sign out shows only when there is no gym to go back to (log out
 * otherwise lives in Settings alone).
 *
 * A gym you are waiting on, or one that suspended you, is listed and says so rather than quietly vanishing: not
 * seeing your gym at all reads as "the app lost it" (docs/TENANCY.md).
 */
export default function ChooseGym() {
  const navigate = useNavigate();
  /** The gym a member picked in the finder to move to (JoinGym), with how they found it and a friend's code. */
  const target = (useLocation().state as { switchTo?: SwitchTarget } | null)?.switchTo ?? null;
  // The words of the gym they are *currently* in. Another gym in the list may call its coaches something else;
  // this screen cannot know that without a read per gym, so it uses the neutral role name for the rest.
  const gymApp = useGymApp();
  const [gyms, setGyms] = useState<MyGym[] | null>(null);
  const [current, setCurrent] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const [list, ctx] = await Promise.all([myGyms(), getGymContext()]);
    setGyms(list);
    setCurrent(ctx?.gymId ?? null);
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  const choose = async (gym: MyGym) => {
    const landing = homeFor(gym.role);
    if (gym.status !== 'active' || !landing) return;
    setBusy(gym.gym_id);
    try {
      await switchGym(gym.gym_id, landing);
    } catch (e) {
      setBusy(null);
      toast.error(errorMessage(e));
    }
  };

  const label = (gym: MyGym) => {
    if (gym.status === 'pending_approval') return 'Waiting for the gym to approve you';
    if (gym.status === 'suspended') return 'Suspended here. Ask the gym';
    if (gym.role === 'admin' || gym.role === 'staff') return 'You run this gym. Use the admin app';
    // Only the row for the gym they are actually in gets that gym's words.
    const own = gym.gym_id === current;
    if (gym.role === 'trainer') return own ? word(gymApp, 'trainer', true) : 'Coach';
    return own ? word(gymApp, 'member', true) : 'Member';
  };

  const here = gyms?.find((g) => g.gym_id === current && g.status === 'active') ?? null;
  // Back leads somewhere only when there is a gym to go back into.
  const home = here ? homeFor(here.role) : null;
  // A member belongs to one gym at a time (0227); a coach may still join another.
  const member = !!gyms?.some((g) => g.role === 'member' && (g.status === 'active' || g.status === 'pending_approval'));

  return (
    <Page className="sessions-page profile-record-page account-settings-page choose-gym-page">
      <PageTitle title="Gyms" back={!!home || !!target} hub={false} fallback={target ? '/choose-gym' : home ?? '/choose-gym'} />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        {target ? (
          <RecordHead kind="Switch gym" title={`Switch to ${target.gym.name}`}>
            Read what moves and what ends, then agree. {target.gym.name} decides whether to accept you.
          </RecordHead>
        ) : (
          <RecordHead kind="Your gyms" title="Where you train">
            {member ? 'Open the gym you train at, or move to another one below.' : 'Pick the gym you are using right now.'}
          </RecordHead>
        )}

        {gyms && gyms.length === 0 && (
          <EmptyState
            icon={Building2}
            title="You have not joined a gym yet"
            message="Join one to see your membership, classes and progress."
            cta={{ label: 'Find your gym', onClick: () => navigate('/join') }}
          />
        )}

        {!target && gyms && gyms.length > 0 && (
          <RecordSection id="gyms" number="01" title="Your gyms">
            <div className="cg-list">
              {gyms.map((gym, i) => (
                <LineRow
                  key={gym.gym_id}
                  // A gym with no logo gets a monogram in its own colour, never the Core Fitness mark (0116).
                  gutter={<GymMark name={gym.name} logoUrl={gym.logo_url} accent={rampFor(gym.accent, 'violet').base} size={38} />}
                  gutterWidth={50}
                  title={gym.name}
                  meta={label(gym)}
                  action={gym.gym_id === current ? <StatusPill label="Current" tone="structure" />
                    : busy === gym.gym_id ? 'Opening…' : undefined}
                  dim={gym.status !== 'active' || gym.role === 'admin' || gym.role === 'staff'}
                  onClick={gym.status === 'active' && homeFor(gym.role) ? () => void choose(gym) : undefined}
                  last={i === gyms.length - 1}
                />
              ))}
            </div>
          </RecordSection>
        )}

        {gyms && (member
          ? <GymSwitch target={target} numberFrom={target ? 1 : 2} />
          : gyms.length > 0 && (
            <RecordSection id="join" number="02" title="Another gym">
              <p className="pr-section-note">Coaching somewhere else too? Join that gym and it shows up in this list.</p>
              <NocButton variant="action" className="w-full" onClick={() => navigate('/join')}>Join another gym</NocButton>
            </RecordSection>
          ))}

        {gyms && !home && !target && (
          <NocButton variant="ghost" icon={<SignOut size={18} />}
            onClick={() => void (async () => { await logout(); navigate('/login'); })()}>
            Sign out
          </NocButton>
        )}
      </article>
    </Page>
  );
}
