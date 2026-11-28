import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabaseClient';
import SkelRows from './ui/SkelRows';

/**
 * An applicant's (or a gym's) set-up answers (0293), question by question in English, with every
 * "Other" in their own words. For an application, "Set up this gym": the gym styles the owner's
 * onboarding opens with ticked (suggested from "How do members use your gym?"); the owner still
 * applies them. Shared with GymDetail for an existing gym's answers.
 */
export interface SetupQuestion { key: string; multi: boolean; text?: boolean; en: string; options: { key: string; en: string }[] }
export type SetupAnswers = Record<string, { picked?: string[]; other?: string; text?: string }>;

const STYLES: { key: string; label: string }[] = [
  { key: 'open_gym', label: 'Open gym' }, { key: 'classes', label: 'Classes' }, { key: 'pt_appointments', label: '1-on-1 appointments' },
  { key: 'coaching_packages', label: 'Coaching packages' }, { key: 'time_slots', label: 'Time slots' },
];

export function SetupAnswersList({ answers }: { answers: SetupAnswers }) {
  const [qs, setQs] = useState<SetupQuestion[] | null>(null);
  useEffect(() => { void supabase.rpc('setup_questions').then(({ data }) => setQs((data ?? []) as SetupQuestion[])); }, []);
  if (!qs) return <SkelRows />;
  return (
    <ol className="setup-answers" data-setup-answers>
      {qs.map((q) => {
        const a = answers[q.key];
        const words = q.text ? [] : (a?.picked ?? []).map((k) => q.options.find((o) => o.key === k)?.en ?? k);
        return (
          <li key={q.key}>
            <b>{q.en}</b>
            <span>{q.text ? (a?.text ?? 'Nothing written') : words.length ? words.join(' · ') : (a?.other ? '' : 'Not answered')}</span>
            {a?.other && <em data-setup-other>Other: {a.other}</em>}
          </li>
        );
      })}
    </ol>
  );
}

export default function ApplicationSetup({ applicationId }: { applicationId: string }) {
  const [data, setData] = useState<{ answers: SetupAnswers; submitted_at: string | null; preset: string[] | null } | null | undefined>(undefined);
  const [styles, setStyles] = useState<string[]>([]);
  const [note, setNote] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void (async () => {
      const { data: d, error } = await supabase.rpc('platform_application_setup', { p_application: applicationId });
      if (error || !d) { setData(null); return; }
      const v = d as { answers: SetupAnswers; submitted_at: string | null; preset: string[] | null };
      setData(v);
      setStyles(v.preset ?? (v.answers.use?.picked ?? []).filter((k) => STYLES.some((s) => s.key === k)));
    })();
  }, [applicationId]);

  if (data === undefined) return <SkelRows />;
  if (data === null) return <p className="muted">The set-up answers could not be read. They arrive with migration 0293.</p>;

  const save = async () => {
    setBusy(true);
    const { error } = await supabase.rpc('platform_set_application_preset', { p_application: applicationId, p_styles: styles });
    setBusy(false);
    setNote(error ? error.message : styles.length ? 'Saved. Their onboarding opens with these ticked.' : 'Cleared. Their onboarding starts with nothing ticked.');
  };

  return (
    <div data-application-setup>
      <p className="muted" style={{ marginTop: 0 }}>
        {data.submitted_at ? `Sent ${new Date(data.submitted_at).toLocaleString('en-PH', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}.`
          : Object.keys(data.answers).length ? 'A draft: they have not sent these yet. Paying and approval wait for it.' : 'Not started yet. Paying and approval wait for it.'}
      </p>
      <SetupAnswersList answers={data.answers} />
      <h4 style={{ margin: '18px 0 6px' }}>Set up this gym</h4>
      <p className="muted" style={{ margin: '0 0 8px' }}>The gym styles their onboarding opens with ticked. The owner still applies them, and can change each one.</p>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} role="group" aria-label="Gym styles">
        {STYLES.map((s) => {
          const on = styles.includes(s.key);
          return (
            <button key={s.key} type="button" className={`btn ${on ? 'primary' : 'ghost'}`} aria-pressed={on} data-preset-style={s.key}
              onClick={() => setStyles((x) => (on ? x.filter((k) => k !== s.key) : [...x, s.key]))}>{s.label}</button>
          );
        })}
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 12 }}>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save()} data-preset-save>Save the setup</button>
        {note && <span className="muted" role="status">{note}</span>}
      </div>
    </div>
  );
}

/** Every "Other" and "anything different" answer, from applicants and gyms: what the system does not do yet. */
export function SetupOthers() {
  const [rows, setRows] = useState<{ source: string; name: string; question: string; answer: string; answered_at: string }[] | null | undefined>(undefined);
  useEffect(() => {
    void supabase.rpc('platform_setup_others').then(({ data, error }) => setRows(error ? null : (data ?? []) as NonNullable<typeof rows>));
  }, []);
  if (rows === undefined) return <SkelRows />;
  if (rows === null) return <p className="muted">These arrive with migration 0293.</p>;
  if (rows.length === 0) return <p className="muted">No one has described anything the system does not do yet.</p>;
  return (
    <ul className="setup-others" data-setup-others>
      {rows.map((r, i) => (
        <li key={i}>
          <span className="muted">{r.name} · {r.source === 'gym' ? 'gym' : 'applicant'} · {r.question}</span>
          <b>{r.answer}</b>
        </li>
      ))}
    </ul>
  );
}
