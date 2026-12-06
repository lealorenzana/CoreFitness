import { useId, useRef, useState } from 'react';
import { ArrowCounterClockwise, ArrowLeft, CalendarBlank, Check, Flame, PencilSimple, Trophy } from '@phosphor-icons/react';
import GlassSheet from '../ui/GlassSheet';
import { NocButton } from '../ui/noc';
import './streak-story.css';
import './streak-settings.css';
import StreakWeeks from './StreakWeeks';
import StreakCalendar from './StreakCalendar';
import { addDays, todayKey } from '../../utils/dates';
import { MILESTONES, TIER_LABEL, closedDaysLabel, flameTier, streakLine, type StreakCard, type StreakWeek } from '../../lib/api/streak';

const STATE_WORDS: Record<StreakWeek['state'], string> = {
  hit: 'Target reached', frozen: 'Frozen, it did not break the streak', miss: 'Target missed',
  restored: 'Restored', paused: 'Paused, it did not break the streak',
  before: 'Before you joined', current: 'This week, still going', future: '',
};
const REASON: Record<string, string> = { sick: 'sick', injury: 'injury', gym_closed: 'gym closed', other: 'other' };
const shortDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString('en-PH', { month: 'short', day: 'numeric' });

/**
 * Weekly consistency, followed by a training calendar and focused target/history views.
 * Counts and restore eligibility remain the server’s decision.
 */
export default function StreakSheet({
  open, onClose, card, onSave, onRestore,
}: {
  open: boolean;
  onClose: () => void;
  card: StreakCard;
  onSave: (target: number, nudges: boolean) => Promise<void>;
  onRestore: () => Promise<void>;
}) {
  const id = useId();
  const [section, setSection] = useState<'activity'|'target'|'history'>('activity');
  const contentRef = useRef<HTMLDivElement>(null);
  const navigate = (next: typeof section) => {
    setSection(next);
    contentRef.current?.parentElement?.scrollTo({ top: 0, behavior: 'instant' });
  };
  const sections = [{key:'activity',label:'Activity'},{key:'target',label:'Target'},{key:'history',label:'History'}] as const;
  const [target, setTarget] = useState(card.target);
  const [nudges, setNudges] = useState(card.nudges);
  const [saving, setSaving] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [reaction, setReaction] = useState(0);
  // A sheet reopened for a changed card starts from the card, not stale edits.
  const [shownFor, setShownFor] = useState(card);
  if (shownFor !== card) { setShownFor(card); setTarget(card.target); setNudges(card.nudges); }

  const tier = flameTier(card.current);
  const best = Math.max(card.best, card.current);
  const next = MILESTONES.find((m) => m > best) ?? null;
  const prev = [...MILESTONES].reverse().find((m) => m <= best) ?? 0;
  // The member's own plan (0030), offered — never applied — as a target (2–5).
  const planTarget = card.planDays >= 2 ? Math.min(5, card.planDays) : null;

  const save = async () => {
    setSaving(true);
    try { await onSave(target, nudges); } finally { setSaving(false); }
  };

  const restore = async () => {
    setRestoring(true);
    try { await onRestore(); } finally { setRestoring(false); }
  };
  const line = streakLine(card);
  const offer = card.restore;

  return (
    <GlassSheet open={open} onClose={onClose} className="streak-settings-sheet" title="Your gym streak"
      leading={<button type="button" className="streak-page-back" aria-label="Back" onClick={onClose}><ArrowLeft size={20}/></button>}
      footer={section==='target'?<NocButton variant="fill" className="w-full" onClick={() => void save()} disabled={saving}>{saving ? 'Saving…' : 'Save target'}</NocButton>:undefined}>
      <div ref={contentRef} className="streak-story streak-settings-content">
      {offer && (
        <section className="streak-restore-notice" aria-label="Restore your streak">
          <p style={{ fontSize: 15, fontWeight: 700, color: 'var(--color-text-primary)' }}>
            Your {offer.lost}-week streak broke
          </p>
          <p style={{ marginTop: 4, fontSize: 13, color: 'var(--color-text-secondary)' }}>
            {offer.left > 0
              ? `Restore it today or it resets tonight. ${offer.left} of ${offer.allowance} left this month.`
              : `No restores left this month. It resets tonight.`}
          </p>
          {offer.left > 0 && (
            <NocButton className="w-full" icon={<ArrowCounterClockwise size={16} weight="bold" />}
              onClick={() => void restore()} disabled={restoring} style={{ marginTop: 12 }}>
              {restoring ? 'Restoring…' : `Restore ${offer.restoredTo} ${offer.restoredTo === 1 ? 'week' : 'weeks'}`}
            </NocButton>
          )}
        </section>
      )}

        <div className="streak-section-tabs" role="tablist" aria-label="Streak sections" onKeyDown={event=>{
          const keys=['ArrowLeft','ArrowRight','Home','End'];if(!keys.includes(event.key))return;
          event.preventDefault();const at=sections.findIndex(s=>s.key===section);
          const next=event.key==='Home'?0:event.key==='End'?2:(at+(event.key==='ArrowRight'?1:2))%3;
          navigate(sections[next].key);(event.currentTarget.querySelectorAll('[role="tab"]')[next] as HTMLButtonElement)?.focus();
        }}>{sections.map(s=><button key={s.key} type="button" id={`${id}-${s.key}`} role="tab" aria-selected={section===s.key} aria-controls={`${id}-panel`} tabIndex={section===s.key?0:-1} onClick={()=>navigate(s.key)}>{s.label}</button>)}</div>
        <div id={`${id}-panel`} role="tabpanel" aria-labelledby={`${id}-${section}`} className="streak-section-content">
        {section==='activity'&&<>
        <section className="streak-summary-widget" aria-label="Current streak">
          <div className="streak-summary-heading"><Flame size={15} weight="fill" aria-hidden />YOUR CONSISTENCY<span>{card.frozen?'Paused':TIER_LABEL[tier]}</span></div>
          <div className="streak-summary-main">
            <div><strong className="streak-summary-number">{card.current}</strong><span>{card.current===1?'week in a row':'weeks in a row'}</span></div>
            <button type="button" className="streak-story-art" data-state={card.frozen ? 'frozen' : card.current > 0 || card.daysThisWeek >= card.target ? 'lit' : 'resting'}
              aria-label="Play the streak mascot animation" onClick={event => {
                setReaction(value => value + 1);
                if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) event.currentTarget.animate([
                  { transform: 'scale(1)' }, { transform: 'scale(1.12,.88)', offset: .18 },
                  { transform: 'translateY(-9px) scale(.94,1.08)', offset: .48 },
                  { transform: 'translateY(0) scale(1.04,.96)', offset: .8 }, { transform: 'scale(1)' },
                ], { duration: 650, easing: 'ease-in-out' });
              }}>
              <picture key={reaction}><source media="(prefers-reduced-motion: reduce)" srcSet="/images/streak-flame-companion.png" /><img src="/images/streak-flame-idle.gif" alt="" /></picture>
            </button>
          </div>
          <p className="streak-summary-caption">{card.frozen ? 'Your progress is safe while your membership is frozen.' : card.current > 0 ? 'One week at a time. Keep showing up for yourself.' : 'Your next chapter starts with this week.'}</p>
          <div className="streak-summary-stats"><button type="button" className="streak-best-widget" onClick={()=>navigate('history')}><Trophy size={14}/><span>Best streak</span><strong>{best} {best===1?'week':'weeks'}</strong></button><button type="button" onClick={()=>navigate('target')}><CalendarBlank size={14}/><span>Target</span><strong>{card.target} days</strong></button></div>
        </section>
          <section className="streak-week-overview" aria-label="This week">
            <p className="streak-chapter">01 / KEEP IT GOING</p>
            <div className="streak-week-heading"><h3>This week</h3><span><strong>{card.daysThisWeek}</strong> / {card.target} training days</span><button type="button" aria-label="Edit weekly target" onClick={()=>navigate('target')}><PencilSimple size={14}/></button></div>
            <div className="streak-story-days" aria-label="Your training days this week">{['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map((day,i)=><div key={day} data-done={!!card.week[i]} data-today={i===card.todayIndex} aria-label={`${day}${card.week[i]?', trained':''}${i===card.todayIndex?', today':''}`}><small>{day.slice(0,1)}</small><span>{card.week[i]?<Check size={15} weight="bold"/>:Number(addDays(todayKey(),i-card.todayIndex).slice(8))}</span></div>)}</div>
            <p className="streak-week-advice" data-tone={line.tone}>{line.text}</p>
            <div className="streak-week-progress" role="progressbar" aria-label="Weekly training target" aria-valuemin={0} aria-valuemax={card.target} aria-valuenow={Math.min(card.daysThisWeek,card.target)}><span style={{width:`${Math.min(card.daysThisWeek/card.target,1)*100}%`}} /></div>
            <p className="streak-count-explainer">Meet your {card.target} day target to add one week to your streak. A check-in or logged workout counts as a training day.</p>
          </section>
      <section style={{ marginTop: 22 }} aria-label="Your training calendar">
        <p className="streak-chapter">02 / EVERY DAY ADDS UP</p>
        <p className="eyebrow">Training calendar</p>
        <StreakCalendar key={`${card.current}:${card.daysThisWeek}:${card.restores.length}`} />
      </section>

        </>}
        {section==='target'&&<>      <section className="streak-target-settings" aria-label="Your weekly target">
        <p className="streak-chapter">MAKE IT YOURS</p>
        <p className="eyebrow">Find your rhythm</p>
        <p className="streak-target-help">Choose a weekly target that fits your life. Consistency starts with a pace you can keep.</p>
        <div className="streak-target-options" role="group" aria-label="Days a week">{[2,3,4,5].map(n=><button key={n} type="button" aria-label={`${n} days`} aria-pressed={target===n} onClick={()=>setTarget(n)}><strong>{n}</strong><span>days</span>{target===n&&<Check size={12} weight="bold" aria-hidden/>}</button>)}</div>
        {planTarget&&planTarget!==target&&<button type="button" onClick={()=>setTarget(planTarget)} className="streak-plan-hint">Your training plan has {card.planDays} days a week. <b>Use {planTarget} days</b></button>}
        <label className="streak-reminder-setting"><span><strong>Remind me before it breaks</strong><small>One reminder when you need every remaining day to meet your weekly target.</small></span><input type="checkbox" role="switch" checked={nudges} onChange={event=>setNudges(event.target.checked)}/></label>
        <div className="streak-target-rules"><h3>How it works</h3><ul className="streak-rules"><li>Check in or log a workout on {card.target} days, Monday to Sunday.</li><li>Rest days never break it. Frozen weeks pause it.</li><li>If a restore is available after a missed week, you can use it the next day.</li></ul>{card.closedDays.length>0&&<p>The gym is closed on {closedDaysLabel(card.closedDays)}, so those days never count as days left.</p>}</div>
      </section>
        </>}
        {section==='history'&&<>      {card.history.length > 0 && (
        <section style={{ marginTop: 22 }} aria-label="Your last twelve weeks">
          <p className="streak-chapter">YOUR JOURNEY</p>
          <p className="eyebrow">Last 12 weeks</p>
          <StreakWeeks weeks={card.history} words={STATE_WORDS} dates />
        </section>
      )}

      <section style={{ marginTop: 18 }} aria-label="Milestones">
        <p className="eyebrow">Milestones</p>
        <div className="streak-road">
          <span className="streak-road__line" />
          <span className="streak-road__fill" style={{ width: `${(Math.min(best, 52) / 52) * 100}%` }} />
          {MILESTONES.map((m) => {
            const done = best >= m;
            const isNext = m === next;
            return (
              <span key={m} className={`streak-road__stop${done ? ' is-done' : ''}${isNext ? ' is-next' : ''}`}
                style={{ left: `${(m / 52) * 100}%` }}>
                <span className="streak-road__dot">{done ? <Check size={11} weight="bold" /> : null}</span>
                <span className="streak-road__label">{m} weeks</span><small className="streak-milestone-state">{done?'Reached':isNext?'Next milestone':'Upcoming'}</small>
              </span>
            );
          })}
        </div>
        <p style={{ marginTop: 26, fontSize: 12.5, color: next ? 'var(--color-secondary)' : 'var(--color-primary-300)' }}>
          {next
            ? `${next - best} more ${next - best === 1 ? 'week' : 'weeks'} to ${next} weeks${prev ? ` · ${prev} already reached` : ''}.`
            : 'Every milestone reached. A whole year of showing up.'}
        </p>
      </section>

      {card.restores.length > 0 && (
        <section style={{ marginTop: 22 }} aria-label="Restores">
          <p className="eyebrow">Restores</p>
          {card.restores.map((r) => (
            <p key={r.week} style={{ marginTop: 6, fontSize: 12.5, color: 'var(--color-text-secondary)' }}>
              Week of {shortDate(r.week)} · {r.kind === 'member' ? 'by you' : `by the desk${r.reason ? ` (${REASON[r.reason]})` : ''}`}
            </p>
          ))}
        </section>
      )}
        </>}
        </div>
      </div>
    </GlassSheet>
  );
}
