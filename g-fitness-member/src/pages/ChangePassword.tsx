import { useNavigate, useLocation } from 'react-router-dom';
import { useState } from 'react';
import { showSuccessToast } from '../utils/errorHandler';
import { supabase } from '../lib/supabaseClient';
import { errorMessage } from '../utils/errorMessage';
import { Page, PageTitle } from '../components/ui/page';
import { Field } from '../components/ui/Field';
import { NocButton } from '../components/ui/noc';
import { RecordHead, RecordSection } from '../components/account/record';
import { PasswordInput, PasswordStrength } from '../components/auth/PasswordFields';
import './sessions.css';
import './account-settings.css';

/**
 * Change password — against real Supabase Auth (Nocturne redesign).
 *
 * This screen used to be theatre. `handleSubmit` ran a `setTimeout(…, 1500)`
 * under a `// Simulate API call` comment, showed "Password changed
 * successfully!" and navigated away. It never contacted Supabase, so every
 * password in the gym stayed exactly as it was while the app said otherwise —
 * and the user would then be locked out of their own expectation at the next
 * login. It also ignored the current-password field entirely.
 *
 * `updateUser` does not verify the existing password, so the current-password
 * field is checked explicitly with `signInWithPassword` first. Without that,
 * anyone with a borrowed unlocked phone could change the account's password
 * without knowing it.
 *
 * **Only eight characters is a rule.** The old list headed "Password
 * Requirements" put mixed case, a number and a symbol beside it, and the form
 * accepted a password with none of them — a requirement the submit does not
 * enforce is a suggestion wearing a uniform. They are now listed as what makes
 * it stronger, under the one thing that is required.
 */

export default function ChangePassword() {
  const navigate = useNavigate();
  const location = useLocation();
  // One screen, two shells. Sending a trainer back to /member/settings drops
  // them into a member layout they have no session role for.
  const isTrainer = location.pathname.startsWith('/trainer');
  const backTo = isTrainer ? '/trainer/settings' : '/member/settings?section=signin';
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const mismatch = confirmPassword.length > 0 && newPassword !== confirmPassword;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isLoading) return;
    setError(null);

    if (!currentPassword || !newPassword || !confirmPassword) {
      setError('Please fill in all fields.');
      return;
    }

    if (newPassword !== confirmPassword) {
      setError('New passwords do not match.');
      return;
    }

    if (newPassword.length < 8) {
      setError('Password must be at least 8 characters.');
      return;
    }
    if (newPassword === currentPassword) { setError('Choose a different password from your current one.'); return; }

    setIsLoading(true);
    try {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user?.email) throw new Error('Your session has expired. Please sign in again.');

      // Verify the current password before changing anything. `updateUser`
      // will happily set a new password without it, which would let anyone
      // holding an unlocked phone take the account over.
      const { error: checkError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });
      if (checkError) {
        setError('Your current password is not correct.');
        return;
      }

      const { error } = await supabase.auth.updateUser({ password: newPassword });
      if (error) throw error;

      showSuccessToast('Password changed');
      navigate(backTo);
    } catch (err) {
      setError(errorMessage(err, 'Could not change your password'));
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Page className="sessions-page profile-record-page account-settings-page">
      <PageTitle back hub={false} fallback={backTo} title="Change password" />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        <RecordHead kind="Account security" title="Password">
          Confirm your current password, then choose a new one with at least 8 characters. You will stay signed in on this phone.
        </RecordHead>
        <form onSubmit={handleSubmit} aria-busy={isLoading}>
          <fieldset disabled={isLoading} style={{ display: 'contents' }}><legend className="sr-only">Change password details</legend>
            <RecordSection id="current" number="01" title="Confirm it's you">
              <div className="account-form">
                <Field label="Current password" as="div">
                  <PasswordInput label="Current password" value={currentPassword} onChange={setCurrentPassword} shown={showCurrent}
                    onToggle={() => setShowCurrent((v) => !v)} placeholder="Your password now" autoComplete="current-password" />
                </Field>
              </div>
              <button type="button" className="account-text-link" onClick={() => navigate('/forgot-password')}>Forgot your current password?</button>
            </RecordSection>
            <RecordSection id="new" number="02" title="New password">
              <div className="account-form">
                <Field label="New password" hint="At least 8 characters." as="div">
                  <PasswordInput label="New password" value={newPassword} onChange={setNewPassword} shown={showNew}
                    onToggle={() => setShowNew((v) => !v)} placeholder="Choose a new one" autoComplete="new-password" />
                </Field>
                <PasswordStrength password={newPassword} />
                <Field label="Confirm new password" as="div">
                  <PasswordInput label="Confirm new password" value={confirmPassword} onChange={setConfirmPassword} shown={showConfirm}
                    onToggle={() => setShowConfirm((v) => !v)} placeholder="Type it again" autoComplete="new-password" />
                  {mismatch && (
                    <span className="block" role="alert" style={{ fontSize: 12.5, marginTop: 6, color: 'var(--color-secondary)' }}>
                      Passwords do not match
                    </span>
                  )}
                  {confirmPassword && !mismatch && <span className="account-inline-status" role="status" style={{ marginTop: 6 }}>Passwords match</span>}
                </Field>
                {error && <p className="account-error" role="alert">{error}</p>}
                <NocButton
                  type="submit"
                  variant="fill"
                  className="w-full"
                  disabled={isLoading || !currentPassword || newPassword.length < 8 || !confirmPassword || newPassword !== confirmPassword || newPassword === currentPassword}
                >
                  {isLoading ? 'Updating…' : 'Change password'}
                </NocButton>
              </div>
            </RecordSection>
          </fieldset>
        </form>
        <RecordSection id="safe" number="03" title="Keeping it safe">
          <ul className="pr-list">
            <li>Use a password you do not use anywhere else.</li>
            <li>A longer phrase is easier to remember and harder to guess.</li>
            <li>Leave out birthdays and names.</li>
          </ul>
        </RecordSection>
      </article>
    </Page>
  );
}
