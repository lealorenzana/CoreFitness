import type { ClassTemplateRow } from '../lib/api/classTemplates';
import { supabase } from '../lib/supabaseClient';
import type { TrainerAvailabilityRow } from '../lib/api/trainerAvailability';
import { listClasses } from '../lib/api/classes';
import { listClassAvailability } from '../lib/api/directory';
import type { ClassRow } from '../types/db';

/**
 * Timetable clash detection and the plan-vs-reality view.
 *
 * The timetable page could add a class but never told you when the plan was
 * impossible: nothing stopped one trainer being scheduled to teach two classes
 * at the same hour, or two classes being put in the same room at once. Both
 * generate real `classes` rows that members can then book.
 */

export type ConflictKind = 'trainer' | 'location' | 'hours';

export interface Conflict {
  kind: ConflictKind;
  /** The two template ids involved, sorted so a pair is reported once. */
  a: string;
  b: string;
  message: string;
}

/** 'HH:MM:SS' → minutes past midnight. */
function minutes(hhmmss: string): number {
  const [h, m] = hhmmss.split(':').map(Number);
  return (h || 0) * 60 + (m || 0);
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

function timeLabel(hhmmss: string): string {
  const [h, m] = hhmmss.split(':').map(Number);
  const hour = h % 12 === 0 ? 12 : h % 12;
  return `${hour}:${String(m ?? 0).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

/**
 * Every clash on the weekly plan.
 *
 * Retired templates are ignored — they generate nothing, so they cannot clash
 * with anything. Location matching is case- and space-insensitive, because
 * "Studio A" and "studio a" are one room.
 */
export function findConflicts(templates: ClassTemplateRow[]): Conflict[] {
  const active = templates.filter((t) => t.active);
  const found: Conflict[] = [];

  for (let i = 0; i < active.length; i++) {
    for (let j = i + 1; j < active.length; j++) {
      const a = active[i];
      const b = active[j];
      if (a.day_of_week !== b.day_of_week) continue;

      const aStart = minutes(a.start_time);
      const bStart = minutes(b.start_time);
      if (!overlaps(aStart, aStart + a.duration_minutes, bStart, bStart + b.duration_minutes)) continue;

      if (a.trainer_id && a.trainer_id === b.trainer_id) {
        found.push({
          kind: 'trainer',
          a: a.id, b: b.id,
          message: `Same trainer is on "${a.name}" (${timeLabel(a.start_time)}) and "${b.name}" (${timeLabel(b.start_time)}) at the same time.`,
        });
      }

      const roomA = a.location?.trim().toLowerCase();
      const roomB = b.location?.trim().toLowerCase();
      if (roomA && roomA === roomB) {
        found.push({
          kind: 'location',
          a: a.id, b: b.id,
          message: `"${a.name}" and "${b.name}" are both in ${a.location} at the same time.`,
        });
      }
    }
  }
  return found;
}

/**
 * Classes scheduled outside the gym's own opening hours.
 *
 * This is what makes `gym_settings.opening_time` / `closing_time` mean anything.
 * Settings has collected both since 0013 and **nothing read either of them** —
 * the gym could set 6am–9pm and still put a class at 4am with no complaint.
 *
 * Returns [] when either bound is unset, rather than assuming a default day: a
 * gym that hasn't told us its hours has not thereby agreed to 9-to-5.
 */
export function findOutOfHours(
  templates: ClassTemplateRow[],
  openingTime: string | null,
  closingTime: string | null
): Conflict[] {
  if (!openingTime || !closingTime) return [];
  const open = minutes(openingTime);
  const close = minutes(closingTime);
  if (close <= open) return [];

  return templates
    .filter((t) => t.active)
    .filter((t) => {
      const start = minutes(t.start_time);
      return start < open || start + t.duration_minutes > close;
    })
    .map((t) => ({
      kind: 'hours' as const,
      a: t.id,
      b: t.id,
      message: `"${t.name}" starts ${timeLabel(t.start_time)}, outside the gym's hours (${timeLabel(openingTime)}–${timeLabel(closingTime)}).`,
    }));
}

/** Ids of every template caught in at least one clash, for flagging in the grid. */
export function conflictedIds(conflicts: Conflict[]): Set<string> {
  const set = new Set<string>();
  for (const c of conflicts) { set.add(c.a); set.add(c.b); }
  return set;
}

/**
 * A trainer's hours are one window per row, and nothing stopped two rows for the
 * same day overlapping — which would offer the same PT slot twice.
 */
export function hoursOverlap(
  existing: TrainerAvailabilityRow[],
  trainerId: string,
  dayOfWeek: number,
  start: string,
  end: string
): TrainerAvailabilityRow | null {
  const s = minutes(start);
  const e = minutes(end);
  return (
    existing.find(
      (a) =>
        a.trainer_id === trainerId &&
        a.day_of_week === dayOfWeek &&
        overlaps(s, e, minutes(a.start_time), minutes(a.end_time))
    ) ?? null
  );
}

export interface UpcomingSession {
  id: string;
  name: string;
  trainerId: string | null;
  startsAt: string;
  durationMinutes: number;
  location: string | null;
  capacity: number;
  /** Real signups from `class_availability` (0016), never a guess. */
  booked: number;
}

/**
 * The dated sessions the timetable has actually produced, with real headcounts.
 *
 * The page showed the recurring *plan* and nothing else, so there was no way to
 * see whether Saturday's class was full — that lived only in the member app.
 * Counts come from the `class_availability` view; a class missing from it is
 * reported as 0 booked rather than omitted, because the session still runs.
 */
export async function loadUpcomingSessions(daysAhead = 14): Promise<UpcomingSession[]> {
  const [classes, availability] = await Promise.all([
    listClasses().catch(() => [] as ClassRow[]),
    listClassAvailability().catch(() => []),
  ]);

  const bookedById = new Map<string, number>();
  for (const a of availability) bookedById.set(a.class_id, a.booked_count);

  const now = Date.now();
  const until = now + daysAhead * 86_400_000;

  return classes
    .filter((c) => {
      if (!c.scheduled_at || c.cancelled_at) return false;
      const t = new Date(c.scheduled_at).getTime();
      return t >= now && t <= until;
    })
    .map((c) => ({
      id: c.id,
      name: c.name,
      trainerId: c.trainer_id,
      startsAt: c.scheduled_at!,
      durationMinutes: c.duration_minutes,
      location: c.location,
      capacity: c.capacity,
      booked: bookedById.get(c.id) ?? 0,
    }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** A dated session on the calendar (2026-10-20): what the week view draws. */
export interface CalendarSession extends UpcomingSession {
  /** The timetable class it came from, or null for a one-off a coach made (0085). */
  templateId: string | null;
  level: string;
  /** 0295: nothing to book; `came` counts the check-ins counted for it (null when it could not be read). */
  dropIn: boolean;
  came: number | null;
  /** 0317: the reason the desk gave when it cancelled this date; null while it runs. */
  cancelled: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
}

/**
 * Every dated class between two local dates (inclusive), with real headcounts —
 * the calendar's week or day, past weeks included. `from`/`to` are YYYY-MM-DD.
 */
export async function loadSessionsBetween(from: string, to: string): Promise<CalendarSession[]> {
  const [classes, availability, mode] = await Promise.all([
    listClasses().catch(() => [] as ClassRow[]),
    listClassAvailability().catch(() => []),
    supabase.rpc('gym_class_dropin').then(({ data }) => (data as string | null) ?? 'per_class', () => 'per_class'),
  ]);
  const bookedById = new Map<string, number>();
  for (const a of availability) bookedById.set(a.class_id, a.booked_count);
  const isDrop = (c: ClassRow) => mode === 'all' || !!c.drop_in;
  const dropIds = classes.filter(isDrop).map((c) => c.id);
  const cameById = new Map<string, number>();
  const counted = dropIds.length
    ? await supabase.rpc('dropin_counts', { p_classes: dropIds }).then(({ data, error }) => {
        if (error) return false;
        for (const r of (data ?? []) as { class_id: string; came: number }[]) cameById.set(r.class_id, r.came);
        return true;
      }, () => false)
    : true;
  const [fy, fm, fd] = from.split('-').map(Number);
  const [ty, tm, td] = to.split('-').map(Number);
  const start = new Date(fy, fm - 1, fd).getTime();
  const end = new Date(ty, tm - 1, td + 1).getTime();
  return classes
    .filter((c) => {
      if (!c.scheduled_at) return false;
      const t = new Date(c.scheduled_at).getTime();
      return t >= start && t < end;
    })
    .map((c) => ({
      id: c.id,
      name: c.name,
      trainerId: c.trainer_id,
      startsAt: c.scheduled_at!,
      durationMinutes: c.duration_minutes,
      location: c.location,
      capacity: c.capacity,
      booked: bookedById.get(c.id) ?? 0,
      templateId: (c as ClassRow & { template_id?: string | null }).template_id ?? null,
      level: c.level,
      dropIn: isDrop(c),
      came: isDrop(c) && counted ? cameById.get(c.id) ?? 0 : null,
      cancelled: c.cancelled_at ? c.cancel_reason ?? 'Cancelled' : null,
      cancelledAt: c.cancelled_at ?? null,
      cancelledBy: c.cancelled_by ?? null,
    }))
    .sort((a, b) => a.startsAt.localeCompare(b.startsAt));
}

/** One past class on the Schedule's History: what ran, who came, and what was cancelled and why (0317). */
export interface ClassHistoryRow extends CalendarSession {
  /** Bookings that were not cancelled; for a cancelled date, 0. */
  bookedNow: number;
  /** Marked came / no-show by the coach or the desk; null where nobody marked anyone. */
  cameMarked: number | null;
  noShows: number;
  /** Members whose booking the cancel closed (their note starts "Class cancelled:"). */
  told: number;
  /** The name of whoever cancelled it; null when the row cannot be read. */
  cancelledByName: string | null;
}

/**
 * Every class between two local dates, newest first, with real counts from `bookings` (read in chunks, so a long
 * range never makes one oversized URL). A count that could not be read is 0 here and the page says counts are
 * from bookings; nothing is estimated.
 */
export async function loadClassHistory(from: string, to: string): Promise<ClassHistoryRow[]> {
  const rows = await loadSessionsBetween(from, to);
  const ids = rows.map((r) => r.id);
  type B = { class_id: string; status: string; attended: string | null; cancellation_note: string | null };
  const bookings: B[] = [];
  for (let i = 0; i < ids.length; i += 120) {
    const { data, error } = await supabase.from('bookings').select('class_id, status, attended, cancellation_note').in('class_id', ids.slice(i, i + 120));
    if (error) throw error;
    bookings.push(...((data ?? []) as B[]));
  }
  const byClass = new Map<string, B[]>();
  for (const b of bookings) byClass.set(b.class_id, [...(byClass.get(b.class_id) ?? []), b]);
  const who = [...new Set(rows.map((r) => r.cancelledBy).filter((x): x is string => !!x))];
  const names = new Map<string, string>();
  if (who.length) {
    const { data } = await supabase.from('profiles').select('id, first_name, last_name').in('id', who);
    for (const p of (data ?? []) as { id: string; first_name: string | null; last_name: string | null }[]) {
      const n = [p.first_name, p.last_name].filter(Boolean).join(' ').trim();
      if (n) names.set(p.id, n);
    }
  }
  return rows.map((r) => {
    const bs = byClass.get(r.id) ?? [];
    const live = bs.filter((b) => b.status !== 'cancelled');
    const marked = live.filter((b) => b.attended === 'came' || b.attended === 'no_show');
    return {
      ...r,
      bookedNow: live.length,
      cameMarked: marked.length ? marked.filter((b) => b.attended === 'came').length : null,
      noShows: marked.filter((b) => b.attended === 'no_show').length,
      told: bs.filter((b) => b.status === 'cancelled' && (b.cancellation_note ?? '').startsWith('Class cancelled:')).length,
      cancelledByName: r.cancelledBy ? names.get(r.cancelledBy) ?? null : null,
    };
  }).sort((a, b) => b.startsAt.localeCompare(a.startsAt));
}
