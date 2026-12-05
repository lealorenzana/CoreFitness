import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Field, TextInput } from '../components/ui/Field';
import { errorMessage } from '../utils/errorMessage';
import { Page, PageTitle } from '../components/ui/page';
import { Eyebrow, NocButton } from '../components/ui/noc';
import { PasswordInput } from '../components/auth/PasswordFields';
import SkelRows from '../components/ui/SkelRows';
import './membership-page-theme.css';
import './account-settings.css';
import { realEmail } from '../lib/api/logins';

/**
 * Change the email you sign in with (Nocturne redesign).
 *
 * Until now this was the one account detail nobody could change. The member
 * Edit Profile screen rendered the field disabled under "Ask the front desk to
 * change the email on your account" — and the front desk had no way to do it
 * either, so the instruction pointed at a door that wasn't there.
 *
 * Two things this screen is careful about.
 *
 * **It does not claim the address has changed.** `updateUser({ email })` sends
 * a confirmation link and changes nothing until that link is clicked, so the
 * success state says a link is waiting and names the address it went to. A
 * "Email updated" toast here would be a lie that only surfaces at the next
 * login, when the old address still works and the new one doesn't.
 *
 * **It re-checks the password first.** An email change is an account takeover
 * if left unguarded: whoever holds an unlocked phone points the login at their
 * own address and then resets the password to it. Supabase has no
 * verify-password endpoint, so the check is a `signInWithPassword` against the
 * current address — the same guard the password screen uses.
 *
 * `profiles.email` is not written here. Migration 0026 syncs it from a trigger
 * on `auth.users`, which fires when the confirmation lands, so the gym's roster
 * updates at the moment the change becomes real rather than the moment it was
 * requested.
 */
export default function ChangeEmail() {
  const navigate = useNavigate();
  const location = useLocation();
  const isTrainer = location.pathname.startsWith('/trainer');
  const backTo = isTrainer ? '/trainer/settings' : '/member/settings?section=signin';

  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [shown, setShown] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    void supabase.auth.getUser().then(({ data: { user }, error }) => {
      if (error || !user?.email) throw error ?? new Error('Your session has expired. Please sign in again.');
      setCurrent(user.email);
    }).catch((err) => setError(errorMessage(err, 'Could not load your email'))).finally(() => setLoading(false));
  }, [retry]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy || !current) return;
    setError(null);
    const target = next.trim().toLowerCase();

    if (!target || !password) {
      setError('Fill in the new email and your password.');
      return;
    }
    // Deliberately loose. Anything stricter starts rejecting real addresses,
    // and the confirmation link is the real proof the mailbox exists.
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)) {
      setError('That does not look like an email address.');
      return;
    }
    if (target === current.toLowerCase()) {
      setError('That is already your email address.');
      return;
    }

    setBusy(true);
    try {
      const { error: checkError } = await supabase.auth.signInWithPassword({
        email: current,
        password,
      });
      if (checkError) {
        setError('That password is not correct.');
        return;
      }

      const { error } = await supabase.auth.updateUser({ email: target });
      if (error) throw error;

      setSentTo(target);
      setPassword('');
    } catch (err) {
      setError(errorMessage(err, 'Could not start the email change'));
    } finally {
      setBusy(false);
    }
  };

  if (sentTo) {
    return (
      <Page className="member-compact-page membership-themed-page account-settings-page">
        <PageTitle back fallback={backTo} title="Check your inbox" subtitle="Confirm your new email address" />
        <section className="account-intro" role="status">
          <span className="account-kicker">Confirmation requested</span>
          <h2>One more step</h2>
          <p className="account-copy">Open the confirmation email sent to your new address.</p>
        </section>
        <section className="account-current">
          <Eyebrow>Link sent to</Eyebrow>
          <p className="break-all" style={{ fontSize: 17, marginTop: 6, color: 'var(--color-text-primary)' }}>{sentTo}</p>
          <div className="rule" style={{ margin: '14px 0' }} />
          {/* The one thing that must not be misread: nothing has moved yet. */}
          <p style={{ fontSize: 13, lineHeight: 1.6, color: 'var(--color-text-secondary)' }}>
            Nothing has changed yet. Keep signing in with{' '}
            <span className="break-all" style={{ color: 'var(--color-text-primary)' }}>{realEmail(current) ?? 'your username'}</span> until confirmation is complete.
          </p>
        </section>
        <ol className="account-steps">
          <li>Open the link in your new inbox. Check spam if the email is missing.</li>
          <li>If you are asked to confirm from your current inbox too, complete that step.</li>
          <li>After confirmation, use your new email to sign in.</li>
        </ol>
        <button type="button" className="account-text-link" onClick={() => { setSentTo(null); setError(null); }}>Use a different email</button>
        <NocButton variant="action" onClick={() => navigate(backTo)} className="w-full">Done</NocButton>
      </Page>
    );
  }

  return (
    <Page className="member-compact-page membership-themed-page account-settings-page">
      <PageTitle back fallback={backTo} title={realEmail(current) || !current ? 'Change email' : 'Add an email'} subtitle="The address you sign in with" />

      <section className="account-intro">
        <span className="account-kicker">Account email</span>
        <h2>Keep your inbox up to date</h2>
        <p className="account-copy">Use an address you can open. We check your password, then send a confirmation link before changing your email.</p>
      </section>
      {loading ? <SkelRows label="Loading your email…" /> : !current ? <div className="account-error" role="alert">{error}<NocButton variant="ghost" onClick={() => { setLoading(true); setError(null); setRetry((n) => n + 1); }}>Try again</NocButton></div> : <>
      <section className="account-current">
        <Eyebrow>Current sign-in</Eyebrow>
        {/* 0236: an account with no email signs in by username; its address is a stand-in, never shown. */}
        <strong>{realEmail(current) ?? 'You sign in with your username. No email added yet.'}</strong>
      </section>

      <form onSubmit={submit} className="account-form" aria-busy={busy}>
        <fieldset disabled={busy}><legend className="sr-only">Change email details</legend>
        <Field label="New email" hint="We send a confirmation link here before anything changes.">
          <TextInput
            type="email"
            inputMode="email"
            autoComplete="email"
            required
            autoCapitalize="none"
            spellCheck={false}
            value={next}
            onChange={(e) => setNext(e.target.value)}
            placeholder="you@example.com"
          />
        </Field>

        <Field label="Your password" hint="Confirms it's you before the address moves." as="div">
          <PasswordInput
            label="Your password"
            shown={shown}
            onToggle={() => setShown((v) => !v)}
            autoComplete="current-password"
            value={password}
            onChange={setPassword}
            placeholder="••••••••"
          />
        </Field>
        <button type="button" className="account-text-link" onClick={() => navigate('/forgot-password')}>Forgot your password?</button>
        </fieldset>
        {error && <p className="account-error" role="alert">{error}</p>}
        <NocButton type="submit" variant="fill" disabled={busy || !next.trim() || !password} className="w-full">
          {busy ? 'Sending…' : 'Send confirmation link'}
        </NocButton>
      </form>

      <p style={{ fontSize: 12.5, lineHeight: 1.6, color: 'var(--color-text-muted)' }}>
        Your gym records update automatically once you confirm, so the front desk always sees the
        address you actually use.
      </p>
      </>}
    </Page>
  );
}
