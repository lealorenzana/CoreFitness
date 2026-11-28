import { useCallback, useEffect, useState } from 'react';
import { Banknote, CheckCircle2, ClipboardList, Clock, Copy, FileCheck2, FileQuestion, Inbox, KeyRound, Layers, Link2, Mail, MapPin, MessageCircle, MessageSquare, Phone, Settings2, ShieldCheck, Sparkles, Users, XCircle } from 'lucide-react';
import {
  applicationAccounts, applicationPayments, confirmApplicationPayment, createGym, deleteApplicant, documentSummaries, emailApplicant, listApplications, rejectApplication,
  setGymPlan, slugFor, splitName, statusLink, type AppPayment, type Application, type DocSummary,
} from '../lib/platform';
import { supabase } from '../lib/supabaseClient';
import ApplicationDocs from '../components/ApplicationDocs';
import DocViewer from '../components/DocViewer';
import ApplicationThread from '../components/ApplicationThread';
import ApplicationSetup, { SetupOthers } from '../components/ApplicationSetup';
import InviteOwner from '../components/InviteOwner';
import Ask from '../components/Ask';
import GymMark from '../components/GymMark';
import Modal from '../components/Modal';
import ViewMenu, { useLook } from '../components/ViewMenu';
import Tiles from '../components/Tiles';
import GymSuggestions from '../components/GymSuggestions';
import MapData from '../components/MapData';
import './applications.css';
import SkelRows from '../components/ui/SkelRows';

const when = (iso: string) =>
  new Date(iso).toLocaleDateString('en-PH', { day: 'numeric', month: 'short', year: 'numeric' });
const STATUS: Record<Application['status'], string> = { pending: 'Waiting', approved: 'Let in', rejected: 'Turned down', withdrawn: 'Called off' };
const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000));

/** The View menu (2026-11-27): how the queue is laid out, and whether the open application sits beside it. */
const VIEWS: [string, string][] = [['list', 'List'], ['details', 'Details'], ['tiles', 'Tiles']];
const VIEW_KEY = 'cf-platform-applications-view';
type Show = 'pending' | 'approved' | 'rejected' | 'withdrawn' | 'all';
type Dialog = { kind: 'in' | 'down' | 'talk' | 'docs' | 'delete' | 'pay' | 'setup'; app: Application } | { kind: 'owner'; gymId: string; app: Application } | { kind: 'others' };

/**
 * Gyms asking to join, from the website — in the admin app's layout
 * (2026-09-28): figures that filter, the list beside what letting a gym in
 * does, and each answer in a popup. Letting a gym in goes straight on to
 * naming its owner, in the next popup.
 */
export default function Applications() {
  const [apps, setApps] = useState<Application[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [show, setShow] = useState<Show>('pending');
  const [dialog, setDialog] = useState<Dialog | null>(null);
  /** 0187: each application's documents, and which have an account behind them. */
  const [docs, setDocs] = useState<Map<string, DocSummary>>(new Map());
  const [accounts, setAccounts] = useState<Set<string>>(new Set());
  /** 0224: what each application on a paid plan owes before approval, and its latest payment. */
  const [pays, setPays] = useState<Map<string, AppPayment>>(new Map());
  const [mailNote, setMailNote] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [a, d, acc, p] = await Promise.all([listApplications(), documentSummaries(), applicationAccounts(), applicationPayments()]);
      setApps(a); setDocs(d); setAccounts(acc); setPays(p); setError(null);
    }
    catch (e) { setError(e instanceof Error ? e.message : 'Could not load the applications'); }
  }, []);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);
  const close = useCallback(() => setDialog(null), []);

  const all = apps ?? [];
  const of = (s: Show) => (s === 'all' ? all : all.filter((a) => a.status === s));
  const waiting = of('pending');
  const oldest = waiting.reduce<Application | null>((o, a) => (!o || a.created_at < o.created_at ? a : o), null);
  const shownAll = of(show).sort((a, b) => (show === 'pending' ? a.created_at.localeCompare(b.created_at) : b.created_at.localeCompare(a.created_at)));
  /** The application open on the right; the first in the list until one is chosen, or when the chosen one leaves the list. */
  const [picked, setPicked] = useState<string | null>(null);
  const open = shownAll.find((a) => a.id === picked) ?? shownAll[0] ?? null;
  const pick = (s: Show) => setShow(show === s ? 'all' : s);
  const [look, saveLook] = useLook('platform.applications', VIEW_KEY, VIEWS, { view: 'list', pane: true });
  /** With the pane off, choosing an application opens it in a popup. */
  const [reading, setReading] = useState(false);
  const choose = (id: string) => { setPicked(id); if (!look.pane) setReading(true); };
  const reader = !open ? <p className="ap-none">Choose an application on the left.</p> : (() => { const app = open; return (
            <article key={app.id} className="app-card" data-app-card>
              <header className="app-top">
                <GymMark name={app.gym_name} logoUrl={null} accent="violet" size={48} />
                <span className="app-title">
                  <span className="name">{app.gym_name}
                    {app.status === 'pending' && daysSince(app.created_at) >= 3 && <span className="ap-wait">{daysSince(app.created_at)} days waiting</span>}
                  </span>
                  <span className="app-sub">
                    Applied {when(app.created_at)}
                    {app.address && <> · {app.address}</>}
                    {app.member_estimate != null && <> · <span data-tip="Their own estimate of how many members the gym has">about {app.member_estimate} members</span></>}
                  </span>
                </span>
                {app.status === 'pending' ? (
                  <span className="actions">
                    <button className="btn ghost" onClick={() => setDialog({ kind: 'down', app })}>Turn down</button>
                    {/* Approve waits for the documents (0187) — the database refuses it too. */}
                    <button className="btn" disabled={!!docs.get(app.id)?.missing.length || (pays.has(app.id) && pays.get(app.id)!.status !== 'paid')}
                      data-tip={docs.get(app.id)?.missing.length ? 'Verify all six documents first'
                        : pays.has(app.id) && pays.get(app.id)!.status !== 'paid' ? `Waits for their payment for ${pays.get(app.id)!.plan_name}` : undefined}
                      onClick={() => setDialog({ kind: 'in', app })}>Let them in</button>
                  </span>
                ) : (
                  <span className="actions">
                    <span className={`ap-state${app.status === 'approved' ? ' ok' : ''}`}><i />{app.status === 'approved' ? 'Let in' : app.status === 'withdrawn' ? 'Called off' : 'Turned down'}</span>
                    {(app.status === 'rejected' || app.status === 'withdrawn') && accounts.has(app.id) && (
                      <button className="btn ghost" onClick={() => setDialog({ kind: 'delete', app })}>Delete their account</button>
                    )}
                  </span>
                )}
              </header>

              <div className="app-boxes">
                <div className="app-box">
                  <span className="app-lbl"><Users size={12} /> Owner</span>
                  <b>{app.owner_name}</b>
                  <span className="app-line"><Mail size={12} /> {app.email}</span>
                  {app.phone && <span className="app-line"><Phone size={12} /> {app.phone}</span>}
                </div>
                <div className="app-box">
                  <span className="app-lbl"><Layers size={12} /> Plan</span>
                  <b>{app.plan_name ? `Wants ${app.plan_name}${app.billing === 'yearly' ? ', yearly' : ''}` : 'No plan chosen'}</b>
                  {pays.has(app.id) ? <PayChip p={pays.get(app.id)!} onCheck={() => setDialog({ kind: 'pay', app })} />
                    : <span className="app-line muted">Nothing to pay before approval</span>}
                </div>
                <div className="app-box">
                  <span className="app-lbl"><FileCheck2 size={12} /> Documents</span>
                  {docs.has(app.id) ? (
                    <>
                      <b>{docs.get(app.id)!.missing.length === 0 ? 'All six verified' : `${docs.get(app.id)!.missing.length} still to verify`}</b>
                      <span className="app-meter" aria-hidden="true"><i style={{ width: `${((6 - docs.get(app.id)!.missing.length) / 6) * 100}%` }} /></span>
                      <button type="button" className={`app-link${docs.get(app.id)!.missing.length === 0 ? ' ok' : ''}`} data-docs-chip onClick={() => setDialog({ kind: 'docs', app })}
                        data-tip={docs.get(app.id)!.missing.length ? `Still needed: ${docs.get(app.id)!.missing.join('; ')}` : 'All six verified and in date'}>
                        Documents {6 - docs.get(app.id)!.missing.length}/6 verified
                        {docs.get(app.id)!.waiting > 0 && <b className="unread">{docs.get(app.id)!.waiting} to check</b>}
                      </button>
                    </>
                  ) : <span className="app-line muted">Loading…</span>}
                </div>
                <div className="app-box">
                  <span className="app-lbl"><Settings2 size={12} /> How the gym works</span>
                  <b>Set-up answers</b>
                  <button type="button" className="app-link" onClick={() => setDialog({ kind: 'setup', app })} data-setup-chip>Read them, set up this gym</button>
                </div>
                <div className="app-box">
                  <span className="app-lbl"><ShieldCheck size={12} /> Sign-in and terms</span>
                  <b>{accounts.has(app.id) ? 'Has an account' : 'No account, status link only'}</b>
                  {/* 0154: which version of the gym documents they agreed to. Before 0154 the field is absent — say nothing. */}
                  {app.terms_version !== undefined && (app.terms_version
                    ? <span className="app-line" data-tip={app.terms_accepted_at ? `Agreed ${when(app.terms_accepted_at)}` : undefined}>Agreed to gym terms (version of {app.terms_version})</span>
                    : <span className="app-line warn" data-tip="Applied before the gym documents were in effect, or the agreement did not reach us"><FileQuestion size={12} /> No agreement to the gym terms recorded</span>)}
                </div>
              </div>

              {/* 0111: the two things worth knowing before you create a gym. Neither blocks anything. */}
              {(app.already_a_gym || (!!app.duplicates && app.duplicates > 0) || app.message || (app.status === 'rejected' && app.reason)) && (
                <div className="app-notes">
                  {app.already_a_gym && <span className="app-line warn">This email already owns a gym here. Letting them in again makes a second one.</span>}
                  {!!app.duplicates && app.duplicates > 0 && <span className="app-line warn">Applied {app.duplicates + 1} times in total, from this email or this gym name.</span>}
                  {app.message && <span className="app-line ap-quote">&ldquo;{app.message}&rdquo;</span>}
                  {app.status === 'rejected' && app.reason && <span className="app-line">Turned down: {app.reason}</span>}
                </div>
              )}

              <footer className="app-foot">
                <span className="ap-foot-lbl">Reach them</span>
                <Reach app={app} onTalk={() => setDialog({ kind: 'talk', app })} />
                <span className="app-tags">
                  {app.contact_pref && <span><MessageCircle size={12} /> Prefers {CONTACT[app.contact_pref]}</span>}
                  {app.heard_from && <span><Sparkles size={12} /> Heard from {app.heard_from}</span>}
                </span>
              </footer>
            </article>
          ); })();

  return (
    <>
      <Tiles items={[
        { icon: Inbox, value: apps ? String(waiting.length) : '…', label: 'Waiting for you', act: waiting.length > 0, onClick: () => pick('pending'), on: show === 'pending' },
        { icon: CheckCircle2, value: apps ? String(of('approved').length) : '…', label: 'Let in', onClick: () => pick('approved'), on: show === 'approved' },
        { icon: XCircle, value: apps ? String(of('rejected').length) : '…', label: 'Turned down', onClick: () => pick('rejected'), on: show === 'rejected' },
        { icon: Users, value: apps ? waiting.reduce((n, a) => n + (a.member_estimate ?? 0), 0).toLocaleString('en-PH') : '…', label: 'Members they say they have',
          tip: 'Each waiting gym\'s own answer to "Roughly how many members?" on the website, added up, the members those gyms would bring onto Core Fitness if you let them in. Their estimate, not a count.' },
        { icon: Clock, value: oldest ? `${daysSince(oldest.created_at)}d` : '—', label: oldest ? `Oldest: ${oldest.gym_name}` : 'Nobody waiting', act: !!oldest && daysSince(oldest.created_at) >= 3 },
      ]} />

      {error && <p className="err">{error}</p>}
      {mailNote && <p className="meta" data-mail-note>{mailNote}</p>}

      {/* 2026-11-22: an inbox. The queue on the left, the chosen application in full beside it, where applicants
          come from on the right. Each box scrolls its own list, so the shell's View all stays out. */}
      <div className={`ap${look.pane ? '' : ' no-pane'}${look.view === 'list' ? '' : ' wide'}`} data-va-keep>
        <section className="card ap-queue">
          <header className="ap-qhead">
            <span className="ap-qtop"><h2 className="section-title"><ClipboardList size={14} /> {show === 'pending' ? 'Waiting for an answer' : show === 'approved' ? 'Let in' : show === 'rejected' ? 'Turned down' : show === 'withdrawn' ? 'Called off' : 'Every application'}</h2>
              <button type="button" className="btn ghost" onClick={() => setDialog({ kind: 'others' })} data-setup-others-open>Unsupported set-ups</button>
              <ViewMenu views={VIEWS} look={look} onChange={saveLook} /></span>
            <div className="filters ap-filters" role="group" aria-label="Show">
              {([['pending', 'Waiting'], ['approved', 'Let in'], ['rejected', 'Turned down'], ['withdrawn', 'Called off'], ['all', 'All']] as [Show, string][]).map(([s, label]) => (
                <button key={s} type="button" className={show === s ? 'on' : ''} aria-pressed={show === s} onClick={() => setShow(s)}>{label}<b>{apps ? of(s).length : ''}</b></button>
              ))}
            </div>
          </header>
          {apps === null ? <SkelRows label="Loading…" /> : shownAll.length === 0 ? (
            <p className="ap-none">{show === 'pending' ? 'No gym is waiting for an answer.' : 'None here.'}</p>
          ) : (
            <ul className={`ap-list ap-${look.view}`} data-view={look.view}>
              {look.view === 'details' && (
                <li className="ap-trow ap-thead" aria-hidden="true"><span>Gym</span><span>Waiting</span><span>Documents</span><span>Payment</span><span>Plan</span><span>Members</span></li>
              )}
              {shownAll.map((a) => {
                const d = docs.get(a.id); const p = pays.get(a.id);
                return (
                  <li key={a.id}>
                    <button type="button" className={`ap-row${look.view === 'details' ? ' ap-trow' : ''}${look.pane && open?.id === a.id ? ' on' : ''}`} aria-current={look.pane && open?.id === a.id} data-app-row onClick={() => choose(a.id)}>
                      {look.view === 'details' ? <>
                        <span className="ap-tgym"><GymMark name={a.gym_name} logoUrl={null} accent="violet" size={26} />
                          <span className="ap-row-text"><b>{a.gym_name}</b><span>{STATUS[a.status]}</span></span>
                          {(!!a.unread || (d?.waiting ?? 0) > 0 || p?.status === 'pending') && <i className="ap-dot" aria-label="Something to look at" />}</span>
                        <span className={a.status === 'pending' && daysSince(a.created_at) >= 3 ? 'warn' : undefined}>{a.status === 'pending' ? `${daysSince(a.created_at)} days` : when(a.created_at)}</span>
                        <span>{d ? `${6 - d.missing.length} of 6` : ''}</span>
                        <span>{p ? (p.status === 'paid' ? 'Paid' : p.status === 'pending' ? 'To check' : 'Not paid') : 'Nothing to pay'}</span>
                        <span>{a.plan_name ?? ''}</span>
                        <span>{a.member_estimate?.toLocaleString('en-PH') ?? ''}</span>
                      </> : <>
                        <GymMark name={a.gym_name} logoUrl={null} accent="violet" size={look.view === 'tiles' ? 40 : 32} />
                        <span className="ap-row-text">
                          <b>{a.gym_name}</b>
                          <span>
                            {a.status === 'pending' ? `${daysSince(a.created_at)}d waiting` : when(a.created_at)}
                            {d && ` · docs ${6 - d.missing.length}/6`}
                            {p && ` · ${p.status === 'paid' ? 'paid' : p.status === 'pending' ? 'payment to check' : 'not paid'}`}
                          </span>
                          {look.view === 'tiles' && <span>{STATUS[a.status]}{a.plan_name ? ` · ${a.plan_name}` : ''}{a.member_estimate ? ` · about ${a.member_estimate} members` : ''}</span>}
                        </span>
                        {(!!a.unread || (d?.waiting ?? 0) > 0 || p?.status === 'pending') && <i className="ap-dot" aria-label="Something to look at" />}
                      </>}
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {look.pane && <section className="card ap-read">
          {reader}
        </section>}

        <aside className="card ap-side">
          <h2 className="section-title"><Inbox size={14} /> Where they come from</h2>
          {all.length === 0 ? (
            <p className="meta" style={{ marginTop: 0 }}>Nobody has applied yet. Applications arrive from the Register your gym form on the website.</p>
          ) : (
            <>
              <div className="mini-figs ap-figs">
                <span><b>{all.length}</b>applied, ever</span>
                <span><b>{all.length ? `${Math.round((of('approved').length / all.length) * 100)}%` : '—'}</b>let in</span>
              </div>
              {/* A typed answer counts as Other (owner, 2026-11-28): the rows are the site's choices, the words open on their own. */}
              <Breakdown title="How they heard of us" icon={Sparkles} rows={tally(all, (a) => heardChoice(a.heard_from))} total={all.length}
                typed={tally(all, (a) => (a.heard_from && !HEARD.includes(a.heard_from.trim()) ? a.heard_from : null)).filter(([k]) => k !== 'Not said')} />
              <Breakdown title="Where the gym is" icon={MapPin} rows={tally(all, (a) => place(a.address))} total={all.length} />
              <Breakdown title="Plan they asked for" icon={Layers} rows={tally(all, (a) => a.plan_name)} total={all.length} />
            </>
          )}
          <details className="ap-how">
            <summary>How letting a gym in works</summary>
            <ol className="steps">
              <li><Link2 size={15} /><span><b>You pick its link</b>The address its members type: …/join/its-name.</span></li>
              <li><FileCheck2 size={15} /><span><b>You verify their documents</b>Permit, DTI/SEC, BIR 2303, barangay clearance, the owner's ID and a photo of the gym's front, Let them in opens once all six are verified.</span></li>
              <li><KeyRound size={15} /><span><b>You name the owner</b>An applicant with an account becomes the owner with the password they chose; anyone else gets a temporary one, shown to you once.</span></li>
              <li><Settings2 size={15} /><span><b>They set the gym up</b>Name, logo and colours at /admin/setup, none of Core Fitness's.</span></li>
              <li><Banknote size={15} /><span><b>A paid plan pays first</b>Once the six are verified they pay on their application page, online, or GCash, Maya or bank with a reference you confirm here. Let them in opens once it is paid; the plan starts that day.</span></li>
              <li><Clock size={15} /><span><b>Or their free trial runs</b>It pays nothing first and ends on its own date; reminders go before it does.</span></li>
              <li><Copy size={15} /><span><b>Later payments, from anywhere</b>GCash, Maya or bank, to the details on Settings → How gyms pay. They send the reference and a screenshot from Your plan; you check it and verify it on Money.</span></li>
            </ol>
          </details>
          <GymSuggestions />
          <MapData />
        </aside>
      </div>

      <Modal open={reading && !look.pane && !!open} onClose={() => setReading(false)} size="lg" label="Application">
        <div className="ap-pop">{reader}</div>
      </Modal>

      <Modal open={dialog?.kind === 'in'} onClose={close} size="sm" label="Let them in">
        {dialog?.kind === 'in' && (
          <Ask
            title={`Let ${dialog.app.gym_name} in?`}
            blurb="The link name is what their members type, …/join/…  Small letters, numbers and dashes, and it cannot be changed casually afterwards."
            fields={[
              { key: 'slug', label: 'Link name', required: true, initial: slugFor(dialog.app.gym_name) },
              // A paid plan they paid for (0224) starts on approval; only an unpriced one is still a choice here.
              ...(!pays.has(dialog.app.id) && dialog.app.plan_key && dialog.app.plan_key !== 'trial' && dialog.app.plan_name ? [{
                key: 'start', label: 'Start them on',
                options: [TRIAL_FIRST, `${dialog.app.plan_name} straight away`],
              }] : []),
            ]}
            confirmLabel="Create the gym"
            onCancel={close}
            onConfirm={async (v) => {
              const app = dialog.app;
              const gymId = await createGym(app.gym_name, v.slug.trim(), app.id);
              // Every gym starts on the free trial (0106); the plan they asked
              // for is one more step, only if you choose it here.
              if (v.start && v.start !== TRIAL_FIRST && app.plan_key) await setGymPlan(gymId, app.plan_key, null);
              await load();
              setMailNote(await emailApplicant(app, 'application_approved', `${app.gym_name} is in`,
                `${app.gym_name} is in. Sign in at https://corefitness-admin.vercel.app with the account you applied with, your email and password, or Google, and set your gym up.`));
              // Since 0222 the application's own account is made the owner with the gym, so there is
              // nobody to name. Before 0222 is pasted the gym has no owner yet: name one as before.
              const { data: owned, error: noMarker } = await supabase.rpc('migration_0222_applied');
              setDialog(noMarker || owned !== true ? { kind: 'owner', gymId, app } : null);
            }}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === 'down'} onClose={close} size="sm" label="Turn down">
        {dialog?.kind === 'down' && (
          <Ask
            title={`Turn ${dialog.app.gym_name} down?`}
            blurb={pays.get(dialog.app.id)?.status === 'paid'
              ? `They are shown the reason you give, so write it for them to read. They have paid ${peso(pays.get(dialog.app.id)!.amount)} by ${pays.get(dialog.app.id)!.method_label}, the gym terms promise it back in full, so refund it.`
              : 'They are shown the reason you give, so write it for them to read.'}
            fields={[{ key: 'reason', label: 'Why', required: true, placeholder: 'Outside the area we can support for now' }]}
            confirmLabel="Turn them down"
            onCancel={close}
            onConfirm={async (v) => {
              const app = dialog.app;
              await rejectApplication(app.id, v.reason.trim()); setDialog(null); await load();
              setMailNote(await emailApplicant(app, 'application_rejected', 'About your application', `We cannot take ${app.gym_name} on right now: ${v.reason.trim()}`));
            }}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === 'talk'} onClose={() => { close(); void load(); }} size="md"
        title={dialog?.kind === 'talk' ? `Messages with ${dialog.app.gym_name}` : ''}
        subtitle={dialog?.kind === 'talk' ? `${dialog.app.owner_name} · ${dialog.app.email}` : undefined}>
        {dialog?.kind === 'talk' && <ApplicationThread app={dialog.app} payDue={pays.has(dialog.app.id)} />}
      </Modal>

      <Modal open={dialog?.kind === 'docs'} onClose={() => { close(); void load(); }} size="md"
        title={dialog?.kind === 'docs' ? `${dialog.app.gym_name}'s documents` : ''}
        subtitle={dialog?.kind === 'docs' ? `${dialog.app.owner_name} · ${dialog.app.email}` : undefined}>
        {dialog?.kind === 'docs' && <ApplicationDocs app={dialog.app} onChanged={() => void load()} />}
      </Modal>

      <Modal open={dialog?.kind === 'setup'} onClose={close} size="md"
        title={dialog?.kind === 'setup' ? `How ${dialog.app.gym_name} works` : ''}
        subtitle={dialog?.kind === 'setup' ? `${dialog.app.owner_name} · their set-up answers` : undefined}>
        {dialog?.kind === 'setup' && <ApplicationSetup applicationId={dialog.app.id} />}
      </Modal>

      <Modal open={dialog?.kind === 'others'} onClose={close} size="md" title="Unsupported set-ups"
        subtitle="Every Other answer from applicants and gyms: what Core Fitness does not do yet">
        {dialog?.kind === 'others' && <SetupOthers />}
      </Modal>

      <Modal open={dialog?.kind === 'pay'} onClose={close} size="sm" label="Their payment">
        {dialog?.kind === 'pay' && pays.get(dialog.app.id) && (
          <PayCheck app={dialog.app} p={pays.get(dialog.app.id)!} onCancel={close} onDone={async (ok, reason) => {
            const app = dialog.app; const p = pays.get(app.id)!;
            await confirmApplicationPayment(p.payment_id!, ok, reason);
            setDialog(null); await load();
            setMailNote(await emailApplicant(app, 'application_message', ok ? 'Your payment is confirmed' : 'We could not find your payment',
              ok ? `We found your ${p.method_label} payment (ref ${p.reference}) for ${p.plan_name}. We let you in next, you will hear from us.`
                 : `We could not find your ${p.method_label} payment (ref ${p.reference}): ${reason}\n\nCheck the reference number and send it again on your application page.`));
          }} />
        )}
      </Modal>

      <Modal open={dialog?.kind === 'delete'} onClose={close} size="sm" label="Delete their account">
        {dialog?.kind === 'delete' && (
          <Ask
            title={`Delete ${dialog.app.owner_name}'s account?`}
            blurb={`They can no longer sign in, and their documents are deleted. ${dialog.app.gym_name}'s application stays in your records. This cannot be undone, they would apply again with a new account.`}
            fields={[]}
            confirmLabel="Delete the account"
            onCancel={close}
            onConfirm={async () => { await deleteApplicant(dialog.app); setDialog(null); await load(); }}
          />
        )}
      </Modal>

      <Modal open={dialog?.kind === 'owner'} onClose={close} size="md" label="Name the owner">
        {dialog?.kind === 'owner' && (
          <InviteOwner gymId={dialog.gymId} gymName={dialog.app.gym_name}
            initial={{ ...splitName(dialog.app.owner_name), email: dialog.app.email, phone: dialog.app.phone }}
            onCancel={close} onDone={close} />
        )}
      </Modal>
    </>
  );
}

const TRIAL_FIRST = 'Free trial first (recommended)';
const CONTACT: Record<string, string> = { call: 'a call', sms: 'SMS', viber: 'Viber', messenger: 'Messenger', whatsapp: 'WhatsApp', email: 'email' };

/** "Purok 2, Mamburao, Occidental Mindoro" → "Occidental Mindoro": the province, or the last part they typed. */
function place(address: string | null): string | null {
  const parts = (address ?? '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.length ? parts[parts.length - 1] : null;
}

function tally(apps: Application[], key: (a: Application) => string | null | undefined): [string, number][] {
  const m = new Map<string, number>();
  for (const a of apps) {
    const k = key(a)?.trim() || 'Not said';
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => (a[0] === 'Not said' ? 1 : b[0] === 'Not said' ? -1 : b[1] - a[1]));
}

/** The website's choices (corefitness-site App.tsx `HEARD`): change both together. Anything else was typed under Other. */
const HEARD = ['Facebook', 'A friend or another gym', 'Google', 'TikTok', 'Instagram', 'A Core Fitness gym', 'Other'];
const heardChoice = (h: string | null | undefined) => (!h?.trim() ? null : HEARD.includes(h.trim()) ? h.trim() : 'Other');
/** A breakdown shows this many rows; the rest are counted in one line that opens them all. */
const SHOW = 5;

function Breakdown({ title, icon: Icon, rows, total, typed }: { title: string; icon: typeof Inbox; rows: [string, number][]; total: number;
  /** What people typed under Other, opened from the Other row. */ typed?: [string, number][] }) {
  const [open, setOpen] = useState<'all' | 'typed' | null>(null);
  // "Not said" stays last and always shows; only the answers are capped.
  const said = rows.filter(([k]) => k !== 'Not said');
  const notSaid = rows.find(([k]) => k === 'Not said');
  const shown = said.slice(0, SHOW);
  const rest = said.slice(SHOW);
  const line = ([k, n]: [string, number]) => (
    <div key={k}>
      <div className="row" style={{ gap: 8 }}>
        <span className="grow" style={{ color: k === 'Not said' ? 'var(--text-3)' : undefined }}>{k}</span>
        {k === 'Other' && typed && typed.length > 0 && <button type="button" className="linky" onClick={() => setOpen('typed')}>See what they wrote</button>}
        <b>{n}</b>
      </div>
      <div className="meter"><span style={{ width: `${(n / total) * 100}%` }} /></div>
    </div>
  );
  const list = open === 'typed' ? typed ?? [] : said;
  return (
    <div style={{ marginTop: 12 }}>
      <div className="meta" style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 6 }}><Icon size={13} /> {title}</div>
      <div className="source-list">
        {shown.map(line)}
        {rest.length > 0 && (
          <div className="row" style={{ gap: 8 }}>
            <span className="grow meta" style={{ margin: 0 }}>{rest.length} more, {rest.reduce((a, [, n]) => a + n, 0)} applications</span>
            <button type="button" className="linky" onClick={() => setOpen('all')}>See all</button>
          </div>
        )}
        {notSaid && line(notSaid)}
      </div>
      <Modal open={open !== null} onClose={() => setOpen(null)} size="sm"
        title={open === 'typed' ? 'What they wrote under Other' : title} subtitle={`${list.length} different answer${list.length === 1 ? '' : 's'}`}>
        <div className="source-list" style={{ maxHeight: '60vh', overflowY: 'auto' }}>
          {list.map(([k, n]) => (
            <div key={k} className="row" style={{ gap: 8, padding: '6px 0' }}><span className="grow">{k}</span><b>{n}</b></div>
          ))}
        </div>
      </Modal>
    </div>
  );
}

/** Every way to reach an applicant, as they asked to be reached first. */
function Reach({ app, onTalk }: { app: Application; onTalk: () => void }) {
  const [copied, setCopied] = useState(false);
  const [copiedPhone, setCopiedPhone] = useState(false);
  const digits = app.phone.replace(/[^0-9+]/g, '');
  const intl = digits.startsWith('+') ? digits : digits.startsWith('0') ? `+63${digits.slice(1)}` : digits;
  const handle = app.contact_handle?.trim() || null;
  const greet = encodeURIComponent(`Hi ${app.owner_name.split(' ')[0]}, this is Core Fitness about ${app.gym_name}'s application.`);
  return (
    <span className="reach">
      <button type="button" onClick={onTalk}>
        <MessageSquare size={13} /> Messages{app.messages ? ` (${app.messages})` : ''}
        {!!app.unread && <span className="unread">{app.unread}</span>}
      </button>
      {/* A laptop cannot call or text (2026-11-02): the number is shown to dial on a phone, and copied with one click. */}
      <button type="button" data-reach-phone onClick={() => void navigator.clipboard.writeText(app.phone).then(() => setCopiedPhone(true))}
        data-tip="Call or text them from your phone, click to copy the number">
        <Phone size={13} /> {app.phone} <span className="reach-hint">{copiedPhone ? 'copied' : 'copy'}</span>
      </button>
      <a href={`viber://chat?number=${encodeURIComponent(intl)}`}>Viber</a>
      <a href={`https://wa.me/${intl.replace('+', '')}?text=${greet}`} target="_blank" rel="noreferrer">WhatsApp</a>
      {app.contact_pref === 'messenger' && handle && (
        <a href={`https://m.me/${encodeURIComponent(handle.replace(/^https?:\/\/(www\.)?(m\.me|facebook\.com)\//, ''))}`} target="_blank" rel="noreferrer">Messenger</a>
      )}
      {/* Gmail in a new tab, the address, subject and a first line already written; the address itself is shown. */}
      <a data-reach-email target="_blank" rel="noreferrer" data-tip="Opens a new email to them in Gmail"
        href={`https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(app.email)}&su=${encodeURIComponent(`Your Core Fitness application, ${app.gym_name}`)}&body=${encodeURIComponent(
        `Hi ${app.owner_name.split(' ')[0]},\n\n` + (app.status_token ? `You can follow your application and write to us here:\n${statusLink(app.status_token)}\n\n` : '') + 'Core Fitness')}`}>
        <Mail size={13} /> {app.email} <span className="reach-hint">Gmail</span>
      </a>
      {app.status_token && (
        <button type="button" onClick={() => void navigator.clipboard.writeText(statusLink(app.status_token!)).then(() => setCopied(true))}
          data-tip="Their private page: where the application stands, your messages, and how to pay once they are in">
          <Copy size={13} /> {copied ? 'Status link copied' : 'Status link'}
        </button>
      )}
    </span>
  );
}

const peso = (n: number) => '₱' + Number(n).toLocaleString('en-PH');

/** 0224: where an application's payment stands. A payment to check opens the check. */
function PayChip({ p, onCheck }: { p: AppPayment; onCheck: () => void }) {
  const what = `${peso(p.amount)} for ${p.plan_name}${p.months === 12 ? ', a year' : ''}`;
  return (
    <span className="chips" data-pay-chip>
      {p.status === 'paid' ? <span className="chip ok"><Banknote size={12} /> Paid {what}{p.method_label ? ` · ${p.method_label}` : ''}</span>
        : p.status === 'pending' ? (
          <button type="button" className="chip" onClick={onCheck} data-pay-check>
            <Banknote size={12} /> {p.method_label} payment to check · ref {p.reference} <b className="unread">check</b>
          </button>
        ) : <span className="chip muted"><Banknote size={12} /> {what} · not paid yet{p.status === 'refused' ? ` (ref ${p.reference} not found)` : ''}</span>}
    </span>
  );
}

/** Confirm a payment found in Core Fitness's own GCash, Maya or bank history — or say it was not, and why. */
function PayCheck({ app, p, onDone, onCancel }: {
  app: Application; p: AppPayment; onDone: (ok: boolean, reason: string | null) => Promise<void>; onCancel: () => void;
}) {
  const [refusing, setRefusing] = useState(false);
  /** 0244: the receipt screenshot the applicant sent with the reference — null when none (or before 0244). */
  const [proof, setProof] = useState<string | null>(null);
  const [bigProof, setBigProof] = useState(false);
  useEffect(() => {
    if (!p.payment_id) return;
    let alive = true;
    void (async () => {
      const { data } = await supabase.rpc('application_payment_proof', { p_payment: p.payment_id });
      if (alive) setProof(typeof data === 'string' ? data : null);
    })();
    return () => { alive = false; };
  }, [p.payment_id]);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const go = async (ok: boolean) => {
    setBusy(true); setErr(null);
    try { await onDone(ok, ok ? null : reason.trim()); }
    catch (e) { setErr(e instanceof Error ? e.message : 'Could not save that'); setBusy(false); }
  };
  return (
    <div className="ask" data-pay-dialog>
      <h3>{app.gym_name}&rsquo;s payment</h3>
      <p className="meta">{peso(p.amount)} for {p.plan_name}{p.months === 12 ? ' (a year)' : ' (a month)'} by {p.method_label}, reference <b>{p.reference}</b>.
        Find it in your own {p.method_label} history before confirming.</p>
      {proof ? (
        <button type="button" className="proof-thumb" onClick={() => setBigProof(true)} data-pay-proof aria-label="See the receipt they sent">
          <img src={proof} alt="" /><span>Their receipt screenshot, tap to look closer</span>
        </button>
      ) : <p className="meta" style={{ margin: 0 }}>No screenshot sent, the reference only.</p>}
      {bigProof && proof && (
        <DocViewer docs={[{ id: 'proof', label: `${app.gym_name}'s receipt`, url: proof, fileName: 'receipt.jpg', status: '', meta: `${p.method_label} · ref ${p.reference}` }]}
          start={0} onClose={() => setBigProof(false)} />
      )}
      {refusing ? (
        <>
          <input value={reason} maxLength={500} placeholder="Why, they read this" aria-label="Why the payment was not found"
            onChange={(e) => setReason(e.target.value)} />
          <div className="actions">
            <button className="btn" disabled={busy || reason.trim().length < 3} onClick={() => void go(false)}>Say it was not found</button>
            <button className="btn ghost" onClick={() => setRefusing(false)}>Back</button>
          </div>
        </>
      ) : (
        <div className="actions">
          <button className="btn" disabled={busy} onClick={() => void go(true)} data-pay-confirm>Confirm, it arrived</button>
          <button className="btn ghost" disabled={busy} onClick={() => setRefusing(true)}>Not found</button>
          <button className="btn ghost" onClick={onCancel}>Cancel</button>
        </div>
      )}
      {err && <p className="err">{err}</p>}
    </div>
  );
}
