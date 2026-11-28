import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import { SetupAnswersList, type SetupAnswers } from './ApplicationSetup';

/**
 * A gym's set-up answers (0293). Off for every gym: switching it on shows the owner a one-time card
 * with the questions. Gyms that applied after 0293 already answered on their application; that is
 * shown when the gym has no answers of its own. Renders nothing before 0293.
 */
type State = { ask: boolean; answers: SetupAnswers; submitted_at: string | null; application: { answers: SetupAnswers; submitted_at: string | null } | null };

export default function GymSetupBox({ gymId }: { gymId: string }) {
  const [s, setS] = useState<State | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const load = async () => {
    const { data, error } = await supabase.rpc('platform_gym_setup', { p_gym: gymId });
    setS(error ? null : (data as State));
  };
  useEffect(() => { void (async () => { await load(); })(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [gymId]);
  if (!s) return null;

  const toggle = async () => {
    setBusy(true);
    await supabase.rpc('platform_set_ask_setup', { p_gym: gymId, p_ask: !s.ask });
    setBusy(false);
    await load();
  };
  const own = Object.keys(s.answers).length > 0;
  const shown = own ? s.answers : s.application?.answers ?? {};
  const sentAt = own ? s.submitted_at : s.application?.submitted_at ?? null;

  return (
    <div style={{ marginTop: 14 }} data-gym-setup>
      <div className="row">
        <span className="grow">
          <span className="name" style={{ fontSize: 13 }}>How the gym works</span>
          <span className="meta">
            {sentAt ? `Set-up answers sent ${new Date(sentAt).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' })}${own ? '' : ', on their application'}`
              : own ? 'A draft: the owner has not sent them yet' : 'No set-up answers yet'}
            {s.ask && !s.submitted_at ? ' · the owner is being asked' : ''}
          </span>
        </span>
        <span className="actions">
          {Object.keys(shown).length > 0 && <button type="button" className="btn ghost" onClick={() => setOpen((o) => !o)}>{open ? 'Hide' : 'Read them'}</button>}
          <button type="button" className="btn ghost" disabled={busy} aria-pressed={s.ask} onClick={() => void toggle()} data-ask-setup>
            {s.ask ? 'Stop asking the owner' : 'Ask the owner the set-up questions'}
          </button>
        </span>
      </div>
      {open && <div style={{ marginTop: 10 }}><SetupAnswersList answers={shown} /></div>}
    </div>
  );
}
