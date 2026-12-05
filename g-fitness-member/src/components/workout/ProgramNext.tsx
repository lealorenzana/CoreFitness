import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarCheck } from '@phosphor-icons/react';
import { ProgressBar } from '../ui/noc';
import { toast } from '../ui/Toast';
import { programProgress, startProgramDay, type ProgressDay } from '../../lib/api/programs';
import { getOpenRoutineSession } from '../../lib/api/routines';
import { errorMessage } from '../../utils/errorMessage';
import { getCurrentMemberId } from '../../services/bookingService';

/**
 * Today's card for the gym program a member follows (0122): the next day not
 * done yet, how far through they are, and one button to start it — the same
 * start the program screen has. Renders nothing when they follow none.
 */
export default function ProgramNext({ onAvailable, list = false }: { primary?: boolean; list?: boolean; onAvailable?: (available: boolean) => void }) {
  const navigate = useNavigate();
  const [days, setDays] = useState<ProgressDay[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    void (async () => {
      const me = await getCurrentMemberId();
      if (!me || !alive) return;
      setMemberId(me);
      try { const d = await programProgress(me); if (alive) { setDays(d); onAvailable?.(d.length > 0); } } catch { if (alive) { setDays([]); onAvailable?.(false); } }
    })();
    return () => { alive = false; };
  }, [onAvailable]);

  if (!memberId || !days || days.length === 0) return null;
  const done = days.filter((d) => d.done).length;
  const next = days.find((d) => !d.done) ?? null;

  const start = async () => {
    if (!next) return;
    setBusy(true);
    try {
      // One workout at a time: an open one is finished first.
      const open = await getOpenRoutineSession(memberId);
      navigate(`/member/track/session/${open ? open.logId : await startProgramDay(next.dayId)}`);
    } catch (e) {
      toast.error(errorMessage(e, 'Could not start that day'));
    } finally {
      setBusy(false);
    }
  };

  // A row on Today's line (owner, 2026-12-05): the icon on the line, the program, the next day, and its two ways in.
  return (
    <div className="today-tile today-day-row today-program" role="group" aria-label="Your program" data-open={list && open ? '' : undefined}>
      {list
        ? <button type="button" className="today-row-hit" aria-expanded={open} aria-label={days[0].programName} onClick={() => setOpen((o) => !o)} />
        : <button type="button" className="today-row-hit" onClick={() => navigate(`/member/program/${days[0].programId}`)} tabIndex={-1} aria-hidden="true" />}
      <span className="today-day-icon" aria-hidden="true"><CalendarCheck size={20} weight="bold" /></span>
      <span className="today-tile-copy">
        <strong>{days[0].programName}</strong>
        <span>{next ? `Week ${next.week} · Day ${next.day}, ${next.workoutName}` : 'Every day done, well finished. Pick your next one under Programs.'}</span>
        {done > 0 && <span className="block" style={{ marginTop: 6 }}><ProgressBar fraction={done / days.length} /></span>}
        <span>{done} of {days.length} days done</span>
        <span className="today-row-actions">
          {next && <button type="button" className="today-row-btn" data-tone="action" onClick={() => void start()} disabled={busy}>{busy ? 'Starting…' : `Start day ${next.day}`}</button>}
          <button type="button" className="today-row-btn" onClick={() => navigate(`/member/program/${days[0].programId}`)}>See all days</button>
        </span>
      </span>
      <span className="today-tile-end"><small>Program</small></span>
    </div>
  );
}
