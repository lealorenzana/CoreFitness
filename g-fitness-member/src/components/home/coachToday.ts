import { useEffect, useState } from 'react';
import { myDueClasswork, roomClasswork } from '../../lib/api/rooms';
import { myCoachings } from '../../lib/api/coaching';
import { coachTimeline, type TimelineItem } from '../../lib/api/coachPlace';
import { todayKey } from '../../utils/dates';

export interface DueWork { id: string; roomId: string; title: string; kind: 'workout' | 'checkin'; dueOn: string; overdue: boolean }
export interface CoachToday {
  /** Open classwork, overdue first (the package room), then what is due this week (every room). */
  work: DueWork[];
  /** The running package's coach and what they wrote: routines and programs, newest first. */
  coach: { first: string; roomId: string; plans: TimelineItem[] } | null;
}

/**
 * Today's coach rows (owner, 2026-12-04): replaces "Due this week". myDueClasswork() still runs the due-tomorrow
 * sweep and only returns work due in the next seven days, so the overdue ones come from the package room itself.
 */
export function useCoachToday(enabled: boolean): CoachToday {
  const [state, setState] = useState<CoachToday>({ work: [], coach: null });
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    void (async () => {
      const [due, list] = await Promise.all([myDueClasswork(), myCoachings().catch(() => null)]);
      const pkg = (list ?? []).find((c) => c.kind === 'pt' && c.iAm === 'member' && c.status === 'active' && c.roomId) ?? null;
      const [work, items] = pkg?.roomId
        ? await Promise.all([roomClasswork(pkg.roomId), coachTimeline(pkg.roomId).catch(() => undefined)])
        : [undefined, undefined];
      const today = todayKey();
      const overdue: DueWork[] = (work ?? [])
        .filter((w) => w.dueOn < today && (w.myStatus === null || w.myStatus === 'assigned' || w.myStatus === 'missing'))
        .sort((a, b) => a.dueOn.localeCompare(b.dueOn))
        .map((w) => ({ id: w.id, roomId: pkg!.roomId!, title: w.title, kind: w.kind, dueOn: w.dueOn, overdue: true }));
      const soon: DueWork[] = due.map((d) => ({ id: d.assignmentId, roomId: d.roomId, title: d.title, kind: d.kind, dueOn: d.dueOn, overdue: false }));
      const plans = (items ?? []).filter((i) => (i.kind === 'routine' || i.kind === 'program') && i.refId)
        .sort((a, b) => b.at.localeCompare(a.at));
      if (!alive) return;
      setState({
        work: [...overdue, ...soon.filter((s) => !overdue.some((o) => o.id === s.id))],
        coach: pkg?.roomId ? { first: pkg.trainerName.split(' ')[0], roomId: pkg.roomId, plans } : null,
      });
    })();
    return () => { alive = false; };
  }, [enabled]);
  return state;
}
