import { useEffect, useState } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { supabase } from '../lib/supabaseClient';
import { Field, TextInput } from '../components/ui/Field';
import { errorMessage } from '../utils/errorMessage';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton } from '../components/ui/noc';
import { RecordHead, RecordRow, RecordSection } from '../components/account/record';
import { PasswordInput } from '../components/auth/PasswordFields';
import SkelRows from '../components/ui/SkelRows';
import './sessions.css';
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

  const currentShown = realEmail(current);
  const pageClass = 'sessions-page profile-record-page account-settings-page';

  if (sentTo) {
    return (
      <Page className={pageClass}>
        <PageTitle back hub={false} fallback={backTo} title="Check your inbox" />
        <article className="pr-document" aria-labelledby="pr-doc-title">
          <RecordHead kind="Confirmation requested" title="One more step">
            Open the confirmation email sent to your new address.
          </RecordHead>
          <RecordSection id="sent" number="01" title="Where things stand">
            <dl className="pr-fields" role="status">
              <RecordRow label="Link sent to" value={sentTo} />
              {/* The one thing that must not be misread: nothing has moved yet. */}
              <RecordRow label="Sign in with" value={currentShown ?? 'Your username'} note="Nothing has changed yet. Keep using this until confirmation is complete." />
            </dl>
          </RecordSection>
          <RecordSection id="next" number="02" title="Next steps">
            <ol className="account-steps">
              <li>Open the link in your new inbox. Check spam if the email is missing.</li>
              <li>If you are asked to confirm from your current inbox too, complete that step.</li>
              <li>After confirmation, use your new email to sign in.</li>
            </ol>
            <div className="pr-body">
              <NocButton variant="action" onClick={() => navigate(backTo)} className="w-full">Done</NocButton>
              <button type="button" className="account-text-link" onClick={() => { setSentTo(null); setError(null); }}>Use a different email</button>
            </div>
          </RecordSection>
        </article>
      </Page>
    );
  }

  return (
    <Page className={pageClass}>
      <PageTitle back hub={false} fallback={backTo} title={currentShown || !current ? 'Change email' : 'Add an email'} />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        <RecordHead kind="Account record" title={currentShown || !current ? 'Email address' : 'Add an email'}>
          Use an address you can open. We check your password, then send a confirmation link before changing your email.
        </RecordHead>
        {loading ? <SkelRows label="Loading your email…" /> : !current ? <div className="account-error" role="alert">{error}<NocButton variant="ghost" onClick={() => { setLoading(true); setError(null); setRetry((n) => n + 1); }}>Try again</NocButton></div> : <>
          <RecordSection id="current" number="01" title="Current sign-in">
            <dl className="pr-fields">
              {/* 0236: an account with no email signs in by username; its address is a stand-in, never shown. */}
              <RecordRow label="Email" value={currentShown ?? 'No email added'} note={currentShown ? undefined : 'You sign in with your username.'} />
            </dl>
          </RecordSection>
          <RecordSection id="email" number="02" title={currentShown ? 'New email' : 'Your email'}>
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
          </RecordSection>
          <RecordSection id="after" number="03" title="After you confirm">
            <p className="pr-section-note">
              Your gym records update automatically once you confirm, so the front desk always sees the address you actually use.
            </p>
          </RecordSection>
        </>}
      </article>
    </Page>
  );
}
