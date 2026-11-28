import { useEffect, useRef, useState } from 'react';
import Modal from './ui/Modal';
import { supabase } from '../lib/supabaseClient';
import { showToast } from '../utils/toast';

/**
 * The set-up questions (0293) for a gym already here, asked once when Core Fitness switches it on from
 * the platform (never by itself). The same list as an applicant's (setup_questions()), English or
 * Filipino. Changes save as a draft a moment after the owner stops; Send needs every question answered.
 */
interface Q { key: string; multi: boolean; text?: boolean; optional?: boolean; en: string; fil: string; options: { key: string; en: string; fil: string }[] }
type Answers = Record<string, { picked?: string[]; other?: string; text?: string }>;

const done = (q: Q, a: Answers[string] | undefined) => !!(q.text || q.optional) || !!(a && ((a.picked?.length ?? 0) > 0 || (a.other ?? '').trim()));

/** Whether to show the Needs you row: asked, and not sent yet. False before 0293 or for anyone but the owner. */
// eslint-disable-next-line react-refresh/only-export-components -- a helper shared with this component; only hot reload in development is affected
export async function setupAsked(): Promise<boolean> {
  const { data, error } = await supabase.rpc('my_gym_setup');
  const s = data as { ask: boolean; submitted_at: string | null } | null;
  return !error && !!s?.ask && !s.submitted_at;
}

export default function SetupQuestionsModal({ open, onClose, onSent }: { open: boolean; onClose: () => void; onSent: () => void }) {
  const [qs, setQs] = useState<Q[] | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [lang, setLang] = useState<'en' | 'fil'>('en');
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!open) return;
    void (async () => {
      const [q, mine] = await Promise.all([supabase.rpc('setup_questions'), supabase.rpc('my_gym_setup')]);
      setQs((q.data ?? []) as Q[]);
      setAnswers(((mine.data as { answers?: Answers } | null)?.answers) ?? {});
    })();
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [open]);

  const save = async (next: Answers, submit: boolean) => {
    const { error } = await supabase.rpc('save_gym_setup', { p_answers: next, p_submit: submit });
    if (error) { showToast(error.message, 'error'); return false; }
    return true;
  };
  const change = (key: string, patch: Answers[string]) => {
    const next = { ...answers, [key]: { ...answers[key], ...patch } };
    setAnswers(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => { void save(next, false); }, 700);
  };
  const toggle = (q: Q, opt: string) => {
    const now = answers[q.key]?.picked ?? [];
    change(q.key, { picked: q.multi ? (now.includes(opt) ? now.filter((x) => x !== opt) : [...now, opt]) : (now.includes(opt) ? [] : [opt]) });
  };
  const left = qs ? qs.filter((q) => !done(q, answers[q.key])).length : 10;
  const send = async () => {
    if (timer.current) clearTimeout(timer.current);
    setBusy(true);
    const ok = await save(answers, true);
    setBusy(false);
    if (ok) { showToast('Sent. Thank you: Core Fitness reads every answer.', 'success'); onSent(); onClose(); }
  };

  return (
    <Modal isOpen={open} onClose={onClose} size="lg" title={lang === 'en' ? 'How your gym works' : 'Paano tumatakbo ang gym ninyo'}
      subtitle={lang === 'en' ? 'Ten questions from Core Fitness, so the system fits the way you run your gym. Your answers save as you go.'
        : 'Sampung tanong mula sa Core Fitness. Kusang nase-save ang mga sagot.'}
      hideFooter>
      <div data-setup-modal className="flex flex-col gap-3" style={{ maxHeight: '64vh', overflowY: 'auto' }}>
        <button type="button" className="a-link self-end" style={{ fontSize: 12.5 }} onClick={() => setLang(lang === 'en' ? 'fil' : 'en')}>{lang === 'en' ? 'Filipino' : 'English'}</button>
        {(qs ?? []).map((q, i) => {
          const a = answers[q.key] ?? {};
          return (
            <fieldset key={q.key} className="a-card" style={{ flexDirection: 'column', gap: 8, padding: '12px 14px' }} data-question={q.key}>
              <legend className="sr-only">{q[lang]}</legend>
              <b style={{ fontSize: 13.5 }}>{i + 1}. {q[lang]}</b>
              {q.text ? (
                <label className="a-input"><textarea rows={3} maxLength={1000} value={a.text ?? ''} aria-label={q[lang]} style={{ width: '100%', background: 'transparent', resize: 'vertical' }}
                  onChange={(e) => change(q.key, { text: e.target.value })} /></label>
              ) : (
                <>
                  <div className="flex flex-wrap gap-1.5">
                    {q.options.map((o) => {
                      const on = (a.picked ?? []).includes(o.key);
                      return <button key={o.key} type="button" className={`a-chip${on ? ' v' : ''}`} aria-pressed={on} onClick={() => toggle(q, o.key)} data-option={o.key}>{o[lang]}</button>;
                    })}
                  </div>
                  <label className="a-input sm"><input value={a.other ?? ''} maxLength={300} placeholder={lang === 'en' ? 'Other, describe' : 'Iba pa, isulat'}
                    aria-label={`${q[lang]}: other`} onChange={(e) => change(q.key, { other: e.target.value })} /></label>
                </>
              )}
            </fieldset>
          );
        })}
      </div>
      <div className="flex items-center justify-end gap-3" style={{ marginTop: 14 }}>
        <span className="a-sub">{left > 0 ? `${left} still to answer` : 'Every question answered'}</span>
        <button type="button" className="a-btn amber" disabled={busy || left > 0 || !qs} onClick={() => void send()} data-setup-send>Send my answers</button>
      </div>
    </Modal>
  );
}
