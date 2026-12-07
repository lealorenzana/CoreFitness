import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Barbell, Camera, CaretDown, ChatCircleText, CheckCircle, ClipboardText, Lock, Plus, Scales } from '@phosphor-icons/react';
import { LineRow, NocButton, Panel, SectionHead, StatusPill } from '../ui/noc';
import { Field, TextArea, TextInput } from '../ui/Field';
import { SkeletonList } from '../ui/Skeleton';
import { toast } from '../ui/Toast';
import { errorMessage } from '../../utils/errorMessage';
import { addDays, todayKey } from '../../utils/dates';
import AssignSheet from './AssignSheet';
import { addPhoto, submitPhotoCheckin } from '../../lib/api/photos';
import {
  WORK_STATUS as STATUS, dueLabel, roomClasswork, startAssignment, submitCheckin, type Classwork, type Room,
} from '../../lib/api/rooms';
import { cropPhoto } from '../ui/PhotoCropper';
import './classwork.css';

type WorkView = 'todo' | 'handedIn';
const needsAction = (work: Classwork) => !work.myStatus || work.myStatus === 'assigned' || work.myStatus === 'missing';

/**
 * A room's Classwork (0129). The trainer sees each piece with its hand-in
 * counts and opens one to review; a member sees only what is set for them,
 * with their own status, and does it from here.
 */
/** `within`: a past package (0312), read only, showing only work set between those times. */
export default function ClassworkTab({ room, mode, within }: { room: Room; mode: 'trainer' | 'member'; within?: { from: string; to: string } }) {
  const navigate = useNavigate();
  const [work, setWork] = useState<Classwork[] | null | undefined>(null);
  const [assigning, setAssigning] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [answer, setAnswer] = useState('');
  const [busy, setBusy] = useState(false);
  const [workView, setWorkView] = useState<WorkView | null>(null);

  const load = useCallback(async () => {
    const all = await roomClasswork(room.id);
    setWork(all && within ? all.filter((w) => w.createdAt >= within.from && w.createdAt < within.to) : all);
  }, [room.id, within]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  if (mode === 'member' && !room.fullAccess) {
    return (
      <Panel>
        <p className="flex items-center" style={{ gap: 8, fontSize: 14, fontWeight: 700, color: 'var(--color-text-primary)' }}>
          <Lock size={18} aria-hidden /> Classwork is part of a paid plan
        </p>
        <p style={{ fontSize: 13, marginTop: 6, color: 'var(--color-text-secondary)' }}>
          Your coach sets workouts and check-ins here, and gives you feedback on each. Ask the front desk about
          upgrading — you can still read your coach's posts in Stream.
        </p>
      </Panel>
    );
  }
  if (work === null) return <SkeletonList />;
  if (work === undefined) return <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>Classwork is not switched on at your gym yet.</p>;

  const today = todayKey();
  const weekEnd = addDays(today, 6);
  const todo = mode === 'member' ? work.filter(needsAction).sort((a, b) => a.dueOn.localeCompare(b.dueOn)) : [];
  const handedIn = mode === 'member' ? work.filter(w => !needsAction(w)).sort((a, b) => b.dueOn.localeCompare(a.dueOn)) : [];
  const view = workView ?? (todo.length > 0 || handedIn.length === 0 ? 'todo' : 'handedIn');
  const groups = (within ? [{ title: '', items: [...work].sort((a, b) => b.dueOn.localeCompare(a.dueOn)) }] : mode === 'trainer' ? [
    { title: 'Due soon', items: work.filter((w) => w.dueOn >= today && w.dueOn <= weekEnd) },
    { title: 'Upcoming', items: work.filter((w) => w.dueOn > weekEnd) },
    { title: 'Past', items: work.filter((w) => w.dueOn < today) },
  ] : view === 'todo' ? [
    { title: 'Overdue', items: todo.filter(w => w.dueOn < today) },
    { title: 'Due this week', items: todo.filter(w => w.dueOn >= today && w.dueOn <= weekEnd) },
    { title: 'Later', items: todo.filter(w => w.dueOn > weekEnd) },
  ] : [{ title: '', items: handedIn }]).filter(g => g.items.length > 0);

  // A photo check-in (0132): the photo joins their private album and is
  // handed in, which shows that one photo to this room's coach only.
  const handInPhoto = async (w: Classwork, raw: File | undefined) => {
    const file = raw ? await cropPhoto(raw, { aspect: 3 / 4, title: 'Frame your check-in photo' }) : null;
    if (!file) return;
    setBusy(true);
    try {
      const id = await addPhoto(file, 'front', null, w.title.slice(0, 200));
      await submitPhotoCheckin(w.id, id);
      toast.success('Photo handed in. Only your coach sees it.');
      setOpen(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, 'That photo could not be handed in'));
    } finally {
      setBusy(false);
    }
  };

  const act = async (w: Classwork) => {
    setBusy(true);
    try {
      if (w.kind === 'workout') {
        navigate(`/member/track/session/${await startAssignment(w.id)}`);
        return;
      }
      const n = w.checkinType === 'weight' ? Number(answer.replace(',', '.')) : null;
      await submitCheckin(w.id, w.checkinType === 'weight' ? null : answer, n);
      toast.success('Turned in. Your coach has been told.');
      setAnswer(''); setOpen(null);
      await load();
    } catch (e) {
      toast.error(errorMessage(e, 'That could not be turned in'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className={mode === 'member' ? 'room-classwork' : 'flex flex-col gap-[14px]'}>
      {mode === 'member' && (
        <div className="room-classwork-top">
          <div className="room-classwork-heading">
            <ClipboardText size={20} weight="duotone" aria-hidden />
            <h2>Classwork</h2>
            {work.length > 0 && todo.length === 0 && !within && (
              <span className="room-classwork-caught-up"><CheckCircle size={15} aria-hidden /> Caught up</span>
            )}
          </div>
          {work.length > 0 && !within && (
            <div className="room-classwork-filters" role="group" aria-label="Filter classwork">
              {([['todo', 'To do', todo.length], ['handedIn', 'Handed in', handedIn.length]] as const).map(([id, label, count]) => (
                <button key={id} type="button" aria-pressed={view === id} onClick={() => { setWorkView(id); setOpen(null); }}>
                  {label} <span>{count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {mode === 'trainer' && !room.archived && !within && (
        <NocButton variant="action" icon={<Plus size={16} />} onClick={() => setAssigning(true)}>Assign</NocButton>
      )}
      {work.length === 0 && (
        <p style={{ fontSize: 13, color: 'var(--color-text-muted)' }}>
          {within ? 'No classwork was set during this package.' : mode === 'trainer' ? 'Nothing set yet. Assign a workout or a check-in — each member turns it in and you return it with a comment.'
            : 'Nothing set for you yet.'}
        </p>
      )}
      {mode === 'member' && work.length > 0 && groups.length === 0 && (
        <p className="room-classwork-empty">{view === 'todo' ? 'You have no assignments to turn in.' : 'Your hand-ins and coach feedback will appear here.'}</p>
      )}

      {groups.map((g) => (
        <section key={g.title} className={mode === 'member' ? 'room-classwork-group' : undefined}>
          {mode === 'trainer' ? g.title && <SectionHead title={g.title} meta={`${g.items.length}`} />
            : g.title && <h3 className="room-classwork-group-label">{g.title}</h3>}
          {g.items.map((w, i) => {
            const icon = w.kind === 'workout' ? <Barbell size={18} aria-hidden /> : <ChatCircleText size={18} aria-hidden />;
            if (mode === 'trainer') {
              return (
                <LineRow key={w.id} gutter={icon} gutterWidth={28} title={w.title} last={i === g.items.length - 1}
                  meta={`Due ${dueLabel(w.dueOn)} · ${w.turnedIn} of ${w.targets} turned in${w.missing ? ` · ${w.missing} missing` : ''}${w.wholeRoom ? '' : ' · some members'}`}
                  action={w.toReview > 0 ? <StatusPill label={`${w.toReview} to review`} tone="action" /> : undefined}
                  onClick={() => navigate(`/trainer/rooms/${room.id}/work/${w.id}`)} />
              );
            }
            const st = w.myStatus ? STATUS[w.myStatus] : null;
            const expanded = open === w.id;
            const MemberIcon = w.kind === 'workout' ? Barbell : w.checkinType === 'photo' ? Camera : w.checkinType === 'weight' ? Scales : ChatCircleText;
            return (
              <div key={w.id} className="room-classwork-item" data-overdue={g.title === 'Overdue' || undefined}>
                <button type="button" className="room-classwork-row" aria-expanded={expanded}
                  onClick={() => { setOpen(expanded ? null : w.id); setAnswer(w.myAnswerText ?? (w.myAnswerNumber?.toString() ?? '')); }}>
                  <span className="room-classwork-icon"><MemberIcon size={20} weight="duotone" aria-hidden /></span>
                  <span className="room-classwork-row-copy">
                    <strong>{w.title}</strong>
                    <span>{w.kind === 'workout' ? 'Workout' : 'Check-in'} · Due {dueLabel(w.dueOn)}{w.myPoints > 0 && ` · +${w.myPoints} points`}</span>
                  </span>
                  <CaretDown className="room-classwork-caret" size={14} aria-hidden />
                  {st && <span className="room-classwork-status"><StatusPill label={st.label} tone={st.tone} /></span>}
                </button>
                {expanded && (
                  <div className="room-classwork-detail">
                    {w.instructions && <p style={{ fontSize: 13, whiteSpace: 'pre-wrap', color: 'var(--color-text-secondary)' }}>{w.instructions}</p>}
                    {w.myReturnComment && (
                      <p style={{ fontSize: 13, marginTop: 8, color: 'var(--color-primary-300)' }}>
                        Your coach: <span style={{ color: 'var(--color-text-primary)' }}>{w.myReturnComment}</span>
                      </p>
                    )}
                    {within ? null : w.kind === 'workout' ? (
                      w.myStatus === 'assigned' || w.myStatus === 'missing' ? (
                        <NocButton variant="action" className="w-full" style={{ marginTop: 10 }} disabled={busy} onClick={() => void act(w)}>
                          Start {w.workoutName ?? 'workout'}
                        </NocButton>
                      ) : <p style={{ fontSize: 13, marginTop: 8, color: 'var(--color-text-muted)' }}>Logged — it turned in by itself.</p>
                    ) : w.checkinType === 'photo' ? (
                      w.myStatus === 'returned' ? (
                        <p style={{ fontSize: 13, marginTop: 8, color: 'var(--color-text-muted)' }}>You handed in a photo.</p>
                      ) : (
                        <label className="flex items-center justify-center noc-press" style={{ marginTop: 10, height: 44, borderRadius: 12,
                          cursor: 'pointer', border: '1px solid var(--color-secondary)', color: 'var(--color-secondary)', fontWeight: 600,
                          fontSize: 14, opacity: busy ? 0.5 : 1 }}>
                          {w.myStatus === 'turned_in' || w.myStatus === 'late' ? 'Hand in a different photo' : 'Take or choose a photo'}
                          <input type="file" accept="image/*" capture="environment" className="hidden" disabled={busy}
                            aria-label={`Photo for ${w.title}`} onChange={(e) => { void handInPhoto(w, e.target.files?.[0]); e.target.value = ''; }} />
                        </label>
                      )
                    ) : w.myStatus === 'returned' ? (
                      <p style={{ fontSize: 13, marginTop: 8, color: 'var(--color-text-muted)' }}>
                        You answered: {w.myAnswerNumber != null ? `${w.myAnswerNumber} kg` : w.myAnswerText}
                      </p>
                    ) : (
                      <>
                        <Field label={w.checkinType === 'weight' ? 'Your weight (kg)' : 'Your answer'} className="mt-3">
                          {w.checkinType === 'weight'
                            ? <TextInput inputMode="decimal" value={answer} aria-label="Your weight in kg"
                                onChange={(e) => setAnswer(e.target.value.replace(/[^0-9.,]/g, '').slice(0, 6))} />
                            : <TextArea rows={3} value={answer} aria-label="Your answer" onChange={(e) => setAnswer(e.target.value.slice(0, 2000))} />}
                        </Field>
                        <NocButton variant="action" className="w-full" style={{ marginTop: 10 }} disabled={busy || !answer.trim()}
                          onClick={() => void act(w)}>
                          {w.myStatus === 'turned_in' || w.myStatus === 'late' ? 'Update' : 'Turn in'}
                        </NocButton>
                      </>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </section>
      ))}

      {mode === 'trainer' && !within && (
        <AssignSheet roomId={room.id} open={assigning} onClose={() => setAssigning(false)}
          onDone={() => { setAssigning(false); void load(); }} />
      )}
    </div>
  );
}
