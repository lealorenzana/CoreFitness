import { useCallback, useEffect, useRef, useState } from 'react';
import { Page, PageTitle } from '../components/ui/page';
import './sessions.css';
import './gym-visits.css';
import { RecordHead, RecordSection } from '../components/account/record';
import { NocButton } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { bookSlot, cancelSlot, listSlots, slotRules, type Slot, type SlotRules } from '../lib/api/slots';
import { addDays, todayKey } from '../utils/dates';
import { errorMessage } from '../utils/errorMessage';
import { useT } from '../lib/i18n';
import PauseNotice from '../components/booking/PauseNotice';
import { getBookingRules, type LateMode } from '../lib/api/bookingRules';

const clock = (t: string) => {
  const [h, m] = t.split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
};
const dayChip = (ymd: string, today: string) => {
  if (ymd === today) return 'Today';
  if (ymd === addDays(today, 1)) return 'Tomorrow';
  const [y, m, d] = ymd.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-PH', { weekday: 'short', day: 'numeric' });
};

/**
 * Book a time (0259, gym styles phase 3): the gym's time slots, a day at a time, as far ahead as the gym allows —
 * each with how full it is, and the member's own place to keep or cancel. The rules (days ahead, slots a day, the
 * cancel cut-off, what the door does) are the owner's, read from the gym and said on the page, never typed.
 */
export default function BookTime() {
  const t = useT();
  const today = todayKey();
  const [rules, setRules] = useState<SlotRules | null | undefined>(undefined);
  const [day, setDay] = useState(today);
  const [slots, setSlots] = useState<Slot[] | null | undefined>(undefined);
  const [busy, setBusy] = useState<string | null>(null);
  const [now] = useState(() => Date.now()); // the moment the page opened
  const request = useRef(0);

  const load = useCallback(async (d: string) => {
    const current = ++request.current;
    setSlots(undefined);
    const next = await listSlots(d, 0);
    if (current === request.current) setSlots(next);
  }, []);
  useEffect(() => {
    void slotRules().then(setRules);
  }, []);
  // 0260: inside the cancel window a cancel may be blocked or only marked late — the gym's choice, said as it is.
  const [lateMode, setLateMode] = useState<LateMode>('block');
  useEffect(() => {
    void getBookingRules().then((r) => {
      if (r) setLateMode(r.lateMode);
    });
  }, []);
  useEffect(() => {
    void (async () => {
      await load(day);
    })();
  }, [day, load]);

  const days = rules ? Array.from({ length: rules.aheadDays + 1 }, (_, i) => addDays(today, i)) : [today];
  const over = (s: Slot) => new Date(`${s.date}T${s.ends}`).getTime() <= now;
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try {
      await fn();
      toast.success(ok);
      await load(day);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const rulesLine = rules
    ? [
        rules.door === 'required'
          ? t('Only members who booked get in during a slot.')
          : t('Your booking keeps your place; others come in while there is room.'),
        rules.perDay === 1 ? t('One slot a day.') : `${rules.perDay} ${t('slots a day.')}`,
        rules.cancelMinutes === 0
          ? t('Cancel any time before it starts.')
          : lateMode === 'block'
            ? `${t('Cancel up to')} ${rules.cancelMinutes} ${t('minutes before.')}`
            : `${t('Cancelling within')} ${rules.cancelMinutes} ${t('minutes of the start is recorded as late.')}`,
      ].join(' ')
    : '';

  const dateLabel = new Date(day + 'T12:00:00').toLocaleDateString('en-PH', {
    weekday: 'long',
    month: 'long',
    day: 'numeric',
  });
  return (
    <Page className="sessions-page profile-record-page gym-visits-page">
      <PageTitle
        back
        fallback="/member/more"
        title={t('Reserve a gym visit')}
        subtitle={t('Pick when you come in')}
      />
      <PauseNotice />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        <RecordHead kind={t('Gym visits')} title={t('Make room for your next visit')}>
          {t('Choose a day, check availability and reserve your place at the gym.')}
        </RecordHead>
        {rules === undefined ? (
          <SkeletonList count={3} />
        ) : rules === null ? (
          <div className="pr-read-error" role="alert">
            <p>{t('Reservation settings could not be loaded.')}</p>
            <button type="button" onClick={() => void slotRules().then(setRules)}>
              {t('Try again')}
            </button>
          </div>
        ) : !rules.on ? (
          <div className="pr-end" data-slots-off>
            <p>{t('Your gym does not use time slots — just come in during opening hours.')}</p>
          </div>
        ) : (
          <>
            <RecordSection id="visit-day" number="01" title={t('Choose a day')}>
              <div className="visit-days" role="group" aria-label={t('Day')}>
                {days.map((d) => (
                  <button type="button" key={d} aria-pressed={d === day} onClick={() => setDay(d)}>
                    <strong>{t(dayChip(d, today))}</strong>
                    <small>
                      {new Date(d + 'T12:00:00').toLocaleDateString('en-PH', {
                        month: 'short',
                        day: 'numeric',
                      })}
                    </small>
                  </button>
                ))}
              </div>
            </RecordSection>
            <RecordSection id="visit-times" number="02" title={dateLabel}>
              <p className="pr-intro">
                {t('Availability includes reservations and members already at the gym.')}
              </p>
              {slots === undefined ? (
                <SkeletonList count={4} />
              ) : slots === null ? (
                <div className="pr-read-error" role="alert">
                  <p>{t('The visit times could not be loaded.')}</p>
                  <button type="button" onClick={() => void load(day)}>
                    {t('Try again')}
                  </button>
                </div>
              ) : slots.length === 0 ? (
                <div className="pr-end" data-no-slots>
                  <p>{t('No slots that day — the gym is closed or runs none.')}</p>
                </div>
              ) : (
                <div data-slots>
                  {slots.map((s) => {
                    const taken = s.booked + s.walkIns,
                      full = taken >= s.capacity,
                      key = s.date + ':' + s.starts,
                      ended = over(s);
                    const left = Math.max(0, s.capacity - taken);
                    return (
                      <article
                        className="visit-slot"
                        key={key}
                        data-slot={key}
                        data-full={full}
                        data-mine={!!s.myBooking}
                      >
                        <div className="visit-slot-head">
                          <h3>
                            {clock(s.starts)} – {clock(s.ends)}
                          </h3>
                          <span className="visit-state" data-mine={!!s.myBooking}>
                            {t(ended ? 'Ended' : s.myBooking ? 'Reserved' : full ? 'Full' : 'Available')}
                          </span>
                        </div>
                        <div className="visit-slot-bottom">
                          <div className="visit-availability">
                            <strong>
                              {s.myBooking
                                ? t('Your place is kept')
                                : ended
                                  ? t('This visit time has ended')
                                  : left + ' ' + t(left === 1 ? 'place left' : 'places left')}
                            </strong>
                            <small>
                              {Math.min(taken, s.capacity)} {t('of')} {s.capacity} {t('places in use')}
                            </small>
                            <progress
                              max={Math.max(1, s.capacity)}
                              value={Math.min(taken, s.capacity)}
                              aria-label={t('Places in use')}
                            />
                          </div>
                          {!ended &&
                            (s.myBooking ? (
                              <NocButton
                                variant="ghost"
                                disabled={busy !== null}
                                onClick={() => void act(key, () => cancelSlot(s.myBooking!), t('Cancelled'))}
                              >
                                {t(busy === key ? 'Cancelling…' : 'Cancel')}
                              </NocButton>
                            ) : (
                              !full && (
                                <NocButton
                                  disabled={busy !== null}
                                  onClick={() =>
                                    void act(
                                      key,
                                      () => bookSlot(s.date, s.starts),
                                      t('Booked — your place is kept'),
                                    )
                                  }
                                >
                                  {t(busy === key ? 'Booking…' : 'Book')}
                                </NocButton>
                              )
                            ))}
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </RecordSection>
            <RecordSection id="visit-rules" number="03" title={t('Before you book')}>
              <p className="pr-intro" data-slot-rules>
                {rulesLine}
              </p>
            </RecordSection>
          </>
        )}
      </article>
    </Page>
  );
}
