import { useEffect, useRef, useState } from 'react';
import { supabase } from './supabase';

/**
 * Set-up questions (0293): ten questions about how the gym really works, a required step after the
 * documents. The questions come from the database (setup_questions(), the same list the platform and
 * the gym app show), in English or Filipino. Every change saves as a draft on the applicant's account
 * a moment after they stop; Send needs every question answered (the database checks again).
 */
export interface SetupQuestion {
  key: string; multi: boolean; text?: boolean; optional?: boolean;
  en: string; fil: string; options: { key: string; en: string; fil: string }[];
}
export type SetupAnswers = Record<string, { picked?: string[]; other?: string; text?: string }>;

const WORDS = {
  en: { title: 'How your gym works', intro: 'Ten questions, so we set Core Fitness up the way you run your gym. Tick everything that fits. If something is done differently, describe it under Other. Your answers save as you go.',
    other: 'Other, describe', optional: 'optional', send: 'Send my answers', resend: 'Send again', saving: 'Saving…', saved: 'Saved', sent: 'Sent. You can still change them until we let you in.',
    left: (n: number) => `${n} still to answer`, ready: 'Every question answered', lang: 'Filipino' },
  fil: { title: 'Paano tumatakbo ang gym ninyo', intro: 'Sampung tanong, para ma-set up namin ang Core Fitness ayon sa pagpapatakbo ninyo. I-tsek ang lahat ng tugma. Kung iba ang paraan ninyo, isulat sa Iba pa. Kusang nase-save ang mga sagot.',
    other: 'Iba pa, isulat', optional: 'hindi kailangan', send: 'Ipadala ang mga sagot', resend: 'Ipadala ulit', saving: 'Sine-save…', saved: 'Na-save', sent: 'Naipadala na. Puwede pa ring baguhin hanggang ma-approve.',
    left: (n: number) => `${n} pa ang sasagutin`, ready: 'Nasagot na lahat', lang: 'English' },
};

const answered = (q: SetupQuestion, a: SetupAnswers[string] | undefined) =>
  !!(q.text || q.optional) || !!(a && ((a.picked?.length ?? 0) > 0 || (a.other ?? '').trim()));

export default function SetupQuestions({ applicationId, locked, onSent }: { applicationId: string; locked: boolean; onSent: () => void }) {
  const [qs, setQs] = useState<SetupQuestion[] | null>(null);
  const [answers, setAnswers] = useState<SetupAnswers>({});
  const [sentAt, setSentAt] = useState<string | null>(null);
  const [lang, setLang] = useState<'en' | 'fil'>('en');
  const [state, setState] = useState<'idle' | 'saving' | 'saved'>('idle');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!supabase) return;
    const sb = supabase;
    void (async () => {
      const [q, mine] = await Promise.all([sb.rpc('setup_questions'), sb.rpc('my_application_setup', { p_application: applicationId })]);
      if (q.error) { setError(q.error.message); return; }
      setQs((q.data ?? []) as SetupQuestion[]);
      const m = mine.data as { answers: SetupAnswers; submitted_at: string | null } | null;
      if (m) { setAnswers(m.answers ?? {}); setSentAt(m.submitted_at); }
    })();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [applicationId]);

  const w = WORDS[lang];
  if (!qs) return error ? <p className="note bad">{error}</p> : <p className="status-sub">…</p>;

  const save = async (next: SetupAnswers, submit: boolean) => {
    if (!supabase) return;
    const { data, error: e } = await supabase.rpc('save_application_setup', { p_application: applicationId, p_answers: next, p_submit: submit });
    if (e) { setError(e.message); setState('idle'); return false; }
    setError(null); setState('saved');
    const r = data as { submitted_at: string | null } | null;
    if (r?.submitted_at) setSentAt(r.submitted_at);
    return true;
  };
  const change = (key: string, patch: SetupAnswers[string]) => {
    const next = { ...answers, [key]: { ...answers[key], ...patch } };
    setAnswers(next);
    setState('saving');
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(next, false); }, 700);
  };
  const toggle = (q: SetupQuestion, opt: string) => {
    const now = answers[q.key]?.picked ?? [];
    const picked = q.multi ? (now.includes(opt) ? now.filter((x) => x !== opt) : [...now, opt]) : (now.includes(opt) ? [] : [opt]);
    change(q.key, { picked });
  };
  const send = async () => {
    if (timer.current) clearTimeout(timer.current);
    setBusy(true);
    if (await save(answers, true)) onSent();
    setBusy(false);
  };
  const left = qs.filter((q) => !answered(q, answers[q.key])).length;

  return (
    <div className="sq" data-setup-questions>
      <div className="sq-top">
        <h2 className="status-h">{w.title}</h2>
        <button type="button" className="link-btn" onClick={() => setLang(lang === 'en' ? 'fil' : 'en')} data-setup-lang>{w.lang}</button>
      </div>
      <p className="status-sub">{w.intro}</p>
      {sentAt && <p className="note" role="status" data-setup-sent>{w.sent}</p>}
      <ol className="sq-list">
        {qs.map((q, i) => {
          const a = answers[q.key] ?? {};
          return (
            <li key={q.key} className={`sq-q${answered(q, a) ? ' is-done' : ''}`} data-question={q.key}>
              <fieldset disabled={locked}>
                <legend><span className="sq-n">{i + 1}</span>{q[lang]}{q.optional && <em> ({w.optional})</em>}</legend>
                {q.text ? (
                  <textarea rows={3} maxLength={1000} value={a.text ?? ''} aria-label={q[lang]} onChange={(e) => change(q.key, { text: e.target.value })} />
                ) : (
                  <>
                    <div className="sq-opts">
                      {q.options.map((o) => {
                        const on = (a.picked ?? []).includes(o.key);
                        return (
                          <label key={o.key} className={`sq-opt${on ? ' on' : ''}`}>
                            <input type={q.multi ? 'checkbox' : 'radio'} name={q.key} checked={on} onChange={() => toggle(q, o.key)} data-option={o.key} />
                            <span>{o[lang]}</span>
                          </label>
                        );
                      })}
                    </div>
                    <input className="sq-other" maxLength={300} value={a.other ?? ''} placeholder={w.other} aria-label={`${q[lang]}: ${w.other}`}
                      onChange={(e) => change(q.key, { other: e.target.value })} data-other={q.key} />
                  </>
                )}
              </fieldset>
            </li>
          );
        })}
      </ol>
      {!locked && (
        <div className="docs-submit">
          <button type="button" className="cta" disabled={busy || left > 0} onClick={() => void send()} data-setup-send>{sentAt ? w.resend : w.send}</button>
          <span className="note">{left > 0 ? w.left(left) : w.ready}{state === 'saving' ? ` · ${w.saving}` : state === 'saved' ? ` · ${w.saved}` : ''}</span>
        </div>
      )}
      {error && <p className="note bad">{error}</p>}
    </div>
  );
}
