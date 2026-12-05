import { useCallback, useEffect, useState } from 'react';
import { Check, FileText, SealCheck, Signature } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { errorMessage } from '../utils/errorMessage';
import { getMyProfile } from '../lib/api/profiles';
import {
  acceptWaiver, myWaiverStatus, parqQuestions,
  type ParqQuestion, type WaiverStatus,
} from '../lib/api/waiver';
import './sessions.css';
import './waiver.css';

const stamp = (d: string | Date) =>
  new Date(d).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

/**
 * The gym's waiver, and the seven PAR-Q questions (0119). Formal style (owner, 2026-12-04): one sheet
 * like a printed consent form, in numbered parts (the waiver word for word, the health questionnaire,
 * the declaration), Yes/No boxes as on paper, and a signature block with name, date and version.
 *
 * Every question must be answered yes or no (a missing answer is somebody who did not read it, not a
 * "no"), and the database refuses the signature otherwise, so this screen only mirrors a rule it could
 * not skip. A yes refers, never blocks. A signed waiver stays readable, word for word the version signed.
 */
export default function Waiver() {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<WaiverStatus | null>(null);
  const [questions, setQuestions] = useState<ParqQuestion[]>([]);
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [agreed, setAgreed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [referred, setReferred] = useState(false);
  const [name, setName] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      // The name on the form comes from the live profile; if it cannot be read, the line is left out.
      const [st, qs, me] = await Promise.all([myWaiverStatus(), parqQuestions(), getMyProfile().catch(() => null)]);
      setStatus(st);
      setQuestions(qs);
      setName(me ? `${me.first_name ?? ''} ${me.last_name ?? ''}`.trim() || null : null);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not load the waiver'));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  if (loading) return <Page className="sessions-page" dockClear={false}><SkeletonList /></Page>;

  if (!status) {
    return (
      <Page className="sessions-page waiver-page" dockClear={false}>
        <PageTitle back hub={false} fallback="/member/membership" title="Waiver" />
        <div className="sessions-empty-state">
          <span className="sessions-empty-icon" aria-hidden="true"><FileText size={30} weight="duotone" /></span>
          <h3>No waiver to sign</h3>
          <p>Your gym has not published a waiver in the app. If they ask you to sign one, it will be here.</p>
        </div>
      </Page>
    );
  }

  const signed = !!status.acceptedAt;
  const answered = questions.filter((q) => q.key in answers).length;
  const allAnswered = questions.length > 0 && answered === questions.length;
  const anyYes = Object.values(answers).some(Boolean);
  const left = questions.length - answered;
  const missing = !allAnswered ? `Answer ${left} more ${left === 1 ? 'question' : 'questions'}`
    : !agreed ? 'Tick the declaration to agree' : 'Ready to sign';

  const sign = async () => {
    setBusy(true);
    try {
      const flagged = await acceptWaiver(status.waiverId, answers);
      setReferred(flagged);
      await load();
      toast.success('Signed. Thank you.');
    } catch (e) {
      toast.error(errorMessage(e, 'That could not be signed'));
    } finally {
      setBusy(false);
    }
  };

  const part = (n: number, title: string, id?: string) => (
    <h3 className="wv-part-title" id={id}><span>Part {n}</span>{title}</h3>
  );

  return (
    <Page className="sessions-page waiver-page" dockClear={false}>
      <PageTitle back hub={false} fallback="/member/membership" title="Waiver" />

      <article className="wv-sheet" aria-labelledby="wv-title">
        {/* ── Document head ── */}
        <header className="wv-head">
          <p className="wv-head-kind">Waiver and health declaration</p>
          <h2 id="wv-title">{status.title}</h2>
          <dl className="wv-meta">
            <div><dt>Version</dt><dd>{status.version}</dd></div>
            <div><dt>Status</dt><dd data-tone={signed ? 'done' : status.required ? 'needed' : undefined}>
              {signed ? `Signed ${stamp(status.acceptedAt as string)}` : status.required ? 'Required before booking' : 'Not signed'}
            </dd></div>
          </dl>
          {!signed && status.required && (
            <p className="wv-notice">Your gym asks you to sign this before you book a class or session. Check in and the free workouts never need it.</p>
          )}
        </header>

        {/* ── Part 1: the waiver, word for word ── */}
        <section className="wv-part">
          {part(1, 'Terms of the waiver')}
          <div className="wv-text"><p>{status.body}</p></div>
        </section>

        {/* ── Part 2: the PAR-Q ── */}
        {!signed && (
          <section className="wv-part" aria-labelledby="wv-parq">
            <div className="wv-part-row">
              {part(2, 'Health questionnaire', 'wv-parq')}
              <span className="wv-count">{answered} of {questions.length}</span>
            </div>
            <p className="wv-instr">Answer every question with Yes or No. A yes never stops you training: the desk is told, so someone can help.</p>

            <ol className="wv-form">
              {questions.map((q, i) => {
                const a = answers[q.key];
                return (
                  <li key={q.key} className="wv-row" data-answer={a === undefined ? undefined : a ? 'yes' : 'no'}>
                    <span className="wv-row-no" aria-hidden>{i + 1}.</span>
                    <p id={`wv-q-${q.key}`}>{q.question}</p>
                    <div className="wv-opts" role="radiogroup" aria-labelledby={`wv-q-${q.key}`}>
                      {([['Yes', true], ['No', false]] as const).map(([label, value]) => (
                        <button key={label} type="button" role="radio" aria-checked={a === value}
                          onClick={() => setAnswers((x) => ({ ...x, [q.key]: value }))}>
                          <span className="wv-box" aria-hidden>{a === value && <Check size={12} weight="bold" />}</span>
                          {label}
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ol>

            {anyYes && (
              <p className="wv-notice" role="note">
                You answered yes to at least one question. You can still sign and train; the desk will know to check in
                with you, and it is worth asking your doctor.
              </p>
            )}
          </section>
        )}

        {/* ── Declaration and signature ── */}
        <section className="wv-part">
          {part(signed ? 2 : 3, 'Declaration')}
          {signed ? (
            <>
              {(status.flagged || referred) && (
                <p className="wv-notice" role="note">
                  <b>You answered yes to a health question.</b> Please talk to the front desk before training hard, and
                  check with your doctor. It does not stop you training: it is so somebody who can help knows.
                </p>
              )}
              <div className="wv-signed">
                <span className="wv-seal" aria-hidden><SealCheck size={30} weight="duotone" /></span>
                <dl className="wv-sig">
                  {name && <div><dt>Signed electronically by</dt><dd>{name}</dd></div>}
                  <div><dt>Date</dt><dd>{stamp(status.acceptedAt as string)}</dd></div>
                  <div><dt>Version signed</dt><dd>{status.version}</dd></div>
                </dl>
              </div>
            </>
          ) : (
            <>
              <label className="wv-agree" data-on={agreed || undefined}>
                <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
                <span className="wv-box" aria-hidden>{agreed && <Check size={12} weight="bold" />}</span>
                <span>I have read this waiver, and my answers above are true.</span>
              </label>
              <dl className="wv-sig wv-sig-lines">
                {name && <div><dt>Name</dt><dd>{name}</dd></div>}
                <div><dt>Date</dt><dd>{stamp(new Date())}</dd></div>
              </dl>
            </>
          )}
        </section>
      </article>

      {!signed && (
        <div className="wv-sign-bar">
          <span>{missing}</span>
          <button type="button" className="wv-sign-btn" disabled={busy || !agreed || !allAnswered} onClick={() => void sign()}>
            <Signature size={17} weight="bold" aria-hidden /> {busy ? 'Signing…' : 'Sign waiver'}
          </button>
        </div>
      )}
    </Page>
  );
}
