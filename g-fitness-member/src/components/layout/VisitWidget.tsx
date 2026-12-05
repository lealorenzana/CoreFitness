import { useEffect, useState } from 'react';
import { Clock } from '@phosphor-icons/react';
import { listSlots, slotRules, type Slot } from '../../lib/api/slots';
import { todayKey } from '../../utils/dates';
import { useT } from '../../lib/i18n';

const time = (t: string) => { const [h, m] = t.split(':').map(Number); return { hm: `${h % 12 || 12}:${String(m).padStart(2, '0')}`, ap: h < 12 ? 'AM' : 'PM' }; };

/**
 * More's Reserve a gym visit as a widget (owner, 2026-12-05): one solid tile in the gym's second colour. Your booked
 * visit as a big time with its day beside it; with none booked, the next time that still has room and how full it is.
 * Read from the gym's own slots (0259), as Today's booking row does; a failed read says so.
 */
export default function VisitWidget({ onOpen, current }: { onOpen: () => void; current: boolean }) {
  const t = useT();
  const [state, setState] = useState<{ mine: Slot | null; open: Slot | null } | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const r = await slotRules();
      const list = r?.on ? await listSlots(todayKey(), r.aheadDays) : null;
      if (!alive) return;
      if (!list) { setState(null); return; }
      const now = Date.now();
      const ahead = list.filter((s) => new Date(`${s.date}T${s.ends}`).getTime() > now);
      setState({ mine: ahead.find((s) => s.myBooking) ?? null, open: ahead.find((s) => s.booked + s.walkIns < s.capacity) ?? null });
    })();
    return () => { alive = false; };
  }, []);

  const shown = state?.mine ?? state?.open ?? null;
  const at = shown ? time(shown.starts) : null;
  const day = shown ? new Date(`${shown.date}T00:00`) : null;
  const taken = shown ? Math.min(shown.booked + shown.walkIns, shown.capacity) : 0;
  return (
    <button type="button" data-more-row className="mb-visit" onClick={onOpen} aria-current={current ? 'page' : undefined}
      aria-label={shown && at ? `${t('Gym visit')}, ${state?.mine ? t('Your visit') : t('Next slot with room')} ${at.hm} ${at.ap}${state?.mine ? '' : `, ${t('Room for')} ${shown.capacity - taken} ${t('of')} ${shown.capacity}`}` : t('Gym visit')}>
      <span className="mb-visit-main">
        <span className="mb-widget-head"><Clock size={15} weight="bold" aria-hidden="true" />{t('Gym visit')}
          {state?.mine && <em>{t('Booked')}</em>}</span>
        {at ? <>
          {/* The gym's own time slots (0259): each slot has the limit the owner set, so say "slot" and "room for". */}
          <small>{state?.mine ? t('Your visit') : t('Next slot with room')}</small>
          <strong>{at.hm}<span>{at.ap}</span></strong>
          {!state?.mine && shown && <span className="mb-visit-room">
            <i style={{ ['--fill' as string]: `${Math.round((taken / Math.max(1, shown.capacity)) * 100)}%` }} aria-hidden="true" />
            {t('Room for')} {shown.capacity - taken} {t('of')} {shown.capacity}
          </span>}
        </> : <small className="mb-visit-note">{state === undefined ? t('Loading') : state === null ? t('Could not load. Open to try again') : t('No open times right now')}</small>}
      </span>
      {day && <span className="mb-visit-day" aria-hidden="true">
        <small>{shown!.date === todayKey() ? t('Today') : day.toLocaleDateString('en-PH', { weekday: 'short' })}</small>
        <strong>{day.getDate()}</strong>
      </span>}
    </button>
  );
}
