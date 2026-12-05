import { useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton } from '../components/ui/noc';
import { RecordHead, RecordRow, RecordSection } from '../components/account/record';
import { toast } from '../components/ui/Toast';
import { UsernameInput } from '../components/account/LoginPieces';
import { myLogin, setMyUsername, usernameShape, type MyLogin } from '../lib/api/logins';
import SkelRows from '../components/ui/SkelRows';
import './sessions.css';
import './account-settings.css';

/**
 * Settings → Username (0236): add, change or remove the name you can sign in
 * with. Removing it is refused while the account has no real email — it would
 * be the only way in (set_my_username() says so too).
 */
export default function ChangeUsername() {
  const navigate = useNavigate();
  const isTrainer = useLocation().pathname.startsWith('/trainer');
  const backTo = isTrainer ? '/trainer/settings' : '/member/settings?section=signin';
  const [login, setLogin] = useState<MyLogin | null | undefined>(undefined);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    void myLogin().then((l) => { setLogin(l); setValue(l?.username ?? ''); }).catch(() => setLogin(null));
  }, [retry]);

  const changed = !!login && value.trim() !== (login.username ?? '');
  const save = async () => {
    if (!login || busy) return;
    const v = value.trim();
    if (!v && !login.hasEmail) { setError('With no email, your username is how you sign in. Change it instead.'); return; }
    if (v && usernameShape(v)) { setError(usernameShape(v)); return; }
    setBusy(true);
    setError(null);
    try {
      const saved = await setMyUsername(v || null);
      toast.success(saved ? `You can sign in as ${saved}` : 'Username removed. Sign in with your email.');
      navigate(backTo);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That could not be saved');
      setBusy(false);
    }
  };

  return (
    <Page className="sessions-page profile-record-page account-settings-page">
      <PageTitle back hub={false} fallback={backTo} title="Username" />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        <RecordHead kind="Account record" title="Username">
          A name you can sign in with, together with your existing password. Changing it keeps your membership and records on this same account.
        </RecordHead>
        {login === undefined ? <SkelRows label="Loading…" />
          : login === null ? <div className="account-error" role="alert">Could not load your username. Check your connection and try again.<NocButton variant="ghost" onClick={() => { setLogin(undefined); setRetry((n) => n + 1); }}>Try again</NocButton></div> : (<>
            <RecordSection id="current" number="01" title="Current sign-in">
              <dl className="pr-fields">
                <RecordRow label="Username" value={<span data-current-username>{login.username ? `@${login.username}` : 'No username added'}</span>}
                  note={login.username ? undefined : 'You sign in with your email.'} />
                <RecordRow label="Email" value={login.hasEmail ? (login.email ?? 'Linked') : 'No email linked'}
                  note={login.hasEmail ? 'Also signs you in.' : 'Your username is your only way in.'} />
              </dl>
            </RecordSection>
            <RecordSection id="username" number="02" title={login.username ? 'Change username' : 'Add a username'}>
              <form className="account-form" aria-busy={busy} onSubmit={(e) => { e.preventDefault(); if (changed) void save(); }}>
                <fieldset disabled={busy}><legend className="sr-only">Your new username</legend>
                  <UsernameInput value={value} onChange={(v) => { setError(null); setValue(v); }} required={!login.hasEmail} />
                </fieldset>
                {error && <p className="account-error" role="alert">{error}</p>}
                {changed && !value.trim() && login.hasEmail && <p className="pr-section-note">Removing your username means you will sign in with your email instead.</p>}
                <NocButton type="submit" variant="fill" className="w-full" disabled={!changed || busy || !!usernameShape(value) || (!value.trim() && !login.hasEmail)}>
                  {busy ? 'Saving…' : value.trim() ? 'Save username' : 'Remove username'}
                </NocButton>
              </form>
            </RecordSection>
            <RecordSection id="rules" number="03" title="Before you save">
              <ul className="pr-list">
                <li>Start and end with a letter or number. Underscores can go in between.</li>
                <li>Your display name on your profile stays the same.</li>
                <li>{login.hasEmail ? 'Your email remains another way to sign in. To remove a username, clear the field and save.' : 'This is your only sign in name. Add an email before removing it.'}</li>
              </ul>
              {!login.hasEmail && <button type="button" className="account-text-link" onClick={() => navigate(isTrainer ? '/trainer/change-email' : '/member/change-email')}>Add a recovery email</button>}
            </RecordSection>
          </>)}
      </article>
    </Page>
  );
}
