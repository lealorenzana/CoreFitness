import { useEffect, useState } from 'react';
import type { UserIdentity } from '@supabase/supabase-js';
import { supabase } from '../../lib/supabaseClient';
import { toast } from '../ui/Toast';
import { LineRow, NocButton, SectionHead } from '../ui/noc';
import { myLogin, realEmail, type MyLogin } from '../../lib/api/logins';
import { errorMessage } from '../../utils/errorMessage';
import SkelRows from '../ui/SkelRows';
import { RecordHead, RecordRow, RecordSection } from './record';

/**
 * Sign-in methods: link a Google account to this one, so "Continue with Google"
 * signs in to it. Trainers matter most — the gym creates their account with an
 * email and password, so a Google sign-in with any other address made a second,
 * empty account. Linked here, Google opens THIS account whatever its address.
 * Uses Supabase's manual identity linking (Authentication → "Allow manual
 * linking" must be on); unlinking needs another way in, so email stays.
 */
export default function SignInMethods({ returnPath, enhanced = false }: { returnPath: string; enhanced?: boolean }) {
  const base = returnPath.startsWith('/trainer') ? '/trainer' : '/member';
  const [ids, setIds] = useState<UserIdentity[] | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmUnlink, setConfirmUnlink] = useState(false);
  const [login, setLogin] = useState<MyLogin | null | undefined>(undefined);

  const [tick, setTick] = useState(0);
  useEffect(() => {
    void (async () => {
      setError(null);
      try {
        const [{ data, error: identityError }, { data: userData, error: userError }] = await Promise.all([
          supabase.auth.getUserIdentities(), supabase.auth.getUser(),
        ]);
        if (identityError || userError) throw identityError ?? userError;
        setIds(data?.identities ?? []);
        setEmail(userData.user?.email ?? null);
      } catch (err) { setError(errorMessage(err, 'Could not load your sign-in methods')); }
    })();
  }, [tick]);
  useEffect(() => {
    if (enhanced) void myLogin().then(setLogin).catch(() => setLogin(null));
  }, [enhanced]);
  useEffect(() => {
    if (ids === null) return;
    // Back from Google after linking: say so once, and clean the address.
    const u = new URL(window.location.href);
    if (u.searchParams.get('linked') === 'google') {
      u.searchParams.delete('linked');
      window.history.replaceState(null, '', u.pathname + u.search);
      if (ids.some((identity) => identity.provider === 'google')) toast.success('Google is linked. You can use Continue with Google to sign in.');
      else toast.error('Google was not linked. Please try again.');
    }
  }, [ids]);

  const google = ids?.find((i) => i.provider === 'google') ?? null;
  const googleEmail = (google?.identity_data as { email?: string } | undefined)?.email ?? null;

  const link = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const sep = returnPath.includes('?') ? '&' : '?';
      const { error } = await supabase.auth.linkIdentity({
        provider: 'google', options: { redirectTo: `${window.location.origin}${returnPath}${sep}linked=google` },
      });
      if (error) {
        setBusy(false);
        setError(/manual linking|disabled/i.test(error.message)
          ? 'Linking Google is not switched on for this app yet. Ask the gym to contact Core Fitness.'
          : /already linked|identity_already_exists/i.test(error.message)
            ? 'That Google account is already used by another Core Fitness account.'
            : error.message);
      }
    } catch (err) { setBusy(false); setError(errorMessage(err, 'Could not link Google')); }
    // On success the browser goes to Google and comes back to returnPath.
  };
  const unlink = async () => {
    if (!google || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error } = await supabase.auth.unlinkIdentity(google);
      if (error) throw error;
      toast.success('Google is unlinked. Use your other sign-in method.');
      setConfirmUnlink(false);
      setTick((n) => n + 1);
    } catch (err) { setError(errorMessage(err, 'Could not unlink Google')); }
    finally { setBusy(false); }
  };

  if (ids === null) return error ? <div role="alert" className="account-error">{error}<NocButton variant="ghost" onClick={() => setTick((n) => n + 1)}>Try again</NocButton></div> : <SkelRows label="Loading sign-in methods…" />;
  if (!enhanced) return (
    <section data-sign-in-methods>
      <SectionHead title="Sign-in methods" />
      <div style={{ marginTop: 4 }}>
        <LineRow title="Email and password" meta={realEmail(email) ?? 'You sign in with your username'} />
        <LineRow title="Google" meta={google ? `Linked${googleEmail ? ` · ${googleEmail}` : ''}` : 'Not linked. Link it to use Continue with Google.'}
          action={busy ? '…' : google ? 'Unlink' : 'Link'} actionTone={google ? 'structure' : 'action'}
          onClick={busy ? undefined : () => void (google ? unlink() : link())} last />
      </div>
      {error && <p role="alert" style={{ fontSize: 13, color: 'var(--color-text-secondary)' }}>{error}</p>}
    </section>
  );
  const signInEmail = realEmail(email);
  return (
    <article className="pr-document" aria-labelledby="pr-doc-title" data-sign-in-methods>
      <RecordHead kind="Account access" title="Your ways in">
        Manage the details you use to sign in. Linking Google keeps it connected to this same account.
      </RecordHead>
      <RecordSection id="details" number="01" title="Sign in details">
        <dl className="pr-fields">
          <RecordRow label="Email" value={signInEmail ?? 'No email added'} note={signInEmail ? undefined : 'Add an address for password recovery.'}
            actions={[{ label: signInEmail ? 'Change email' : 'Add an email', to: `${base}/change-email` }]} />
          <RecordRow label="Username" value={login === undefined ? 'Loading…' : login === null ? 'Unavailable' : login.username ? `@${login.username}` : 'No username added'}
            actions={[{ label: login?.username ? 'Change username' : 'Add username', to: `${base}/username` }]} />
          <RecordRow label="Password" value="Manage your sign in password" actions={[{ label: 'Change password', to: `${base}/change-password` }]} />
        </dl>
      </RecordSection>
      <RecordSection id="connected" number="02" title="Connected account">
        <dl className="pr-fields">
          <RecordRow label="Google" value={google ? 'Linked' : 'Not linked'}
            note={google ? googleEmail ?? undefined : 'Use Google to sign in to this account.'}
            actions={confirmUnlink ? [] : [{ label: busy ? 'Working…' : google ? 'Unlink' : 'Link Google', onClick: busy ? undefined : () => google ? setConfirmUnlink(true) : void link() }]} />
        </dl>
        {/* Unlinking asks right here, under the row it changes. */}
        {confirmUnlink && (
          <div className="pr-confirm" role="group" aria-label="Unlink Google">
            <p>Make sure you can sign in with your email or username and password before unlinking Google.</p>
            {error && <p className="account-error" role="alert">{error}</p>}
            <div className="pr-confirm-actions">
              <NocButton variant="ghost" disabled={busy} onClick={() => { setConfirmUnlink(false); setError(null); }}>Keep linked</NocButton>
              <NocButton variant="fill" disabled={busy} onClick={() => void unlink()}>{busy ? 'Unlinking…' : 'Unlink Google'}</NocButton>
            </div>
          </div>
        )}
        <p className="pr-section-note">Choose the Google account you want to use. If it already belongs to another Core Fitness account, it cannot be linked here.</p>
        {error && !confirmUnlink && <p className="account-error" role="alert">{error}</p>}
      </RecordSection>
    </article>
  );
}
