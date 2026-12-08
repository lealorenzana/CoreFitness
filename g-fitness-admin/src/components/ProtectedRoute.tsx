import { useEffect, useState } from 'react';
import { Navigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { getGymContext } from '../lib/gymContext';
import { DeletionPending } from './DeleteAccount';
import Suspended from './Suspended';
import type { Appeal } from './account/SuspensionAppeal';
import SkelRows from './ui/SkelRows';

interface ProtectedRouteProps {
  children: React.ReactNode;
  /**
   * Restrict to admins. Use on anything that changes the shape of the business
   * or who has access — plan pricing, trainer management, settings. Everything
   * else is front-desk work that staff are expected to do.
   */
  adminOnly?: boolean;
}

/**
 * Gates the admin dashboard on the real `profiles` row, not a localStorage flag.
 *
 * Two things this checks that the previous version didn't:
 *   - `status === 'active'`, so a suspended or archived account can't keep using
 *     the dashboard just because its password still works.
 *   - the 'staff' role (migration 0011), which otherwise couldn't sign in at all.
 */
export default function ProtectedRoute({ children, adminOnly = false }: ProtectedRouteProps) {
  const [status, setStatus] =
    useState<'checking' | 'authorized' | 'unauthorized' | 'forbidden' | 'unset-up' | 'waiting-for-owner' | 'invite' | 'set-up' | 'deleting' | 'suspended'>('checking');
  /** 0225: the account asked to be deleted — when it is erased; keeping it re-runs the check. */
  const [eraseAfter, setEraseAfter] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [suspension, setSuspension] = useState<{ reason: string; suspended_at: string; appeal?: Appeal } | null>(null);
  const [inviteToken, setInviteToken] = useState('');
  const { pathname } = useLocation();

  useEffect(() => {
    let active = true;

    async function checkAccess() {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) {
        if (active) setStatus('unauthorized');
        return;
      }
      // An invited login that has not finished its first sign-in (0202).
      const meta = session.user.user_metadata;
      if (meta?.invite_pending && typeof meta.invite_token === 'string') {
        if (active) { setInviteToken(meta.invite_token); setStatus('invite'); }
        return;
      }
      // 0236: a login made or reset at the desk — the slip's one-time password worked once.
      if (meta?.must_change_password === true) {
        if (active) setStatus('set-up');
        return;
      }
      // Suspended by Core Fitness (0226): nothing opens; they are shown why.
      const { data: sus } = await supabase.rpc('my_platform_suspension');
      // Only a real answer counts: a reason, as text. Anything else (null, an empty reply) is not a suspension.
      if (sus && typeof (sus as { reason?: unknown }).reason === 'string') {
        if (active) { setSuspension(sus as { reason: string; suspended_at: string; appeal?: Appeal }); setStatus('suspended'); }
        return;
      }
      // Asked to delete the account (0225): nothing opens until they keep it or leave.
      const { data: del } = await supabase.rpc('my_account_deletion');
      const pending = (del as { pending: { erase_after: string } | null } | null)?.pending ?? null;
      if (pending) {
        if (active) { setEraseAfter(pending.erase_after); setStatus('deleting'); }
        return;
      }
      // The role is the one in *this gym* (lib/gymContext, 0104): the same
      // person can own one gym and be a member of another.
      const profile = await getGymContext();

      if (!active) return;

      const isStaffOrAdmin = profile?.role === 'admin' || profile?.role === 'staff';
      if (!isStaffOrAdmin || profile?.status !== 'active') {
        setStatus('unauthorized');
        return;
      }
      // A gym nobody has set up yet (0107). Its owner types in its name, hours,
      // colour and prices before seeing a dashboard of blanks; the front desk
      // cannot — those are the owner's to decide — so staff are simply told.
      // Skipped on /admin/setup itself, which is where they are being sent.
      if (!profile!.onboarded && pathname !== '/admin/setup') {
        setStatus(profile!.role === 'admin' ? 'unset-up' : 'waiting-for-owner');
        return;
      }
      // Signed in and allowed in the dashboard, but not for this page. Sending
      // them to the login screen here would look like a session failure and
      // invite a pointless re-login, so it's a distinct state.
      setStatus(adminOnly && profile!.role !== 'admin' ? 'forbidden' : 'authorized');
    }

    checkAccess();
    const {
      data: { subscription },
      // Outside the callback: supabase-js awaits it while holding its auth lock, and checkAccess's
      // getSession() waits for that lock, so a token renewal mid sign in hung on Loading (2026-12-08).
      // A renewal changes nobody's access, and re-checking on it fed a renew/check loop until Auth
      // answered 429 and signed the owner out; INITIAL_SESSION is the check already run above.
    } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'TOKEN_REFRESHED' || event === 'INITIAL_SESSION') return;
      setTimeout(() => void checkAccess(), 0);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [adminOnly, pathname, tick]);

  if (status === 'invite') return <Navigate to={`/admin/invite/${inviteToken}`} replace />;
  if (status === 'set-up') return <Navigate to="/admin/set-up-login" replace />;
  if (status === 'suspended' && suspension) return <Suspended reason={suspension.reason} since={suspension.suspended_at} appeal={suspension.appeal} />;
  if (status === 'deleting' && eraseAfter) return <DeletionPending eraseAfter={eraseAfter} onKept={() => setTick((n) => n + 1)} />;
  if (status === 'checking') {
    return (
      <SkelRows label="Loading…" />
    );
  }

  if (status === 'unauthorized') {
    return <Navigate to="/admin/login" replace />;
  }

  if (status === 'unset-up') {
    return <Navigate to="/admin/setup" replace />;
  }

  if (status === 'waiting-for-owner') {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 text-center"
        style={{ background: 'var(--color-bg)', color: 'var(--color-text-secondary)' }}>
        <p className="max-w-sm text-sm">
          This gym is not set up yet. Its owner signs in first and fills in the gym's details, hours
          and prices — after that, the desk works as normal.
        </p>
      </div>
    );
  }

  if (status === 'forbidden') {
    return <Navigate to="/dashboard" replace />;
  }

  return <>{children}</>;
}
