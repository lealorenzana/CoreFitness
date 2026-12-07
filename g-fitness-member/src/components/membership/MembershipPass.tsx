import { useState, type CSSProperties } from 'react';
import { Link } from 'react-router-dom';
import { ArrowCounterClockwise, ArrowUpRight, CaretRight, IdentificationCard, PaperPlaneTilt, QrCode, Warning } from '@phosphor-icons/react';
import CheckInSheet from '../ui/CheckInSheet';
import { ProgressBar } from '../ui/noc';
import { membershipTerm } from '../../utils/membershipTerm';
import type { MemberHome } from '../../services/memberHomeService';
import '../../pages/membership-hub.css';
import '../ui/widget-gradients.css';
import './membership-stripe.css';
import '../home/today-background-fix.css';

/** 'YYYY-MM-DD' as a local date, never through UTC (Manila is UTC+8). */
function localDate(key: string): Date {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}
const shortDate = (d: Date) => d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });

/**
 * The membership pass (owner, 2026-12-04): a solid card in the gym's colour with the plan big, Renew beside it,
 * the term as one dot a day and the warning when it ends soon. Drawn on You → Membership and on Today; on Today
 * (`onFlip`, see FlippingPass) a tap on the card turns it over, and Renew still goes to Renew.
 */
export default function MembershipPass({ home, renewalRequest, onFlip, inert }: {
  home: MemberHome;
  renewalRequest?: { planName: string | null } | null;
  onFlip?: () => void;
  inert?: boolean;
}) {
  const [checkInOpen, setCheckInOpen] = useState(false);
  const term = membershipTerm(home.daysLeft, home.neverExpires);
  const termTotal = home.startDate && home.expiryDate
    ? Math.round((localDate(home.expiryDate).getTime() - localDate(home.startDate).getTime()) / 86_400_000)
    : null;
  const status: { label: string; tone: 'structure' | 'action' | 'muted' } =
    !home.planName ? { label: 'None', tone: 'muted' }
    : home.frozen ? { label: 'Frozen', tone: 'muted' }
    : home.expired ? { label: 'Expired', tone: 'action' }
    : home.cancelled ? { label: 'Cancelled', tone: 'action' }
    : home.expiringSoon ? { label: 'Ending soon', tone: 'action' }
    : { label: 'Active', tone: 'structure' };

  return (
    <section className="membership-pass membership-credit-card" aria-label="Membership pass" data-status-tone={status.tone} data-opens={onFlip ? '' : undefined} inert={inert}>
      {/* A tap anywhere turns the card over; Renew and the request line sit above this button. */}
      {onFlip && <button type="button" className="membership-pass-open" onClick={onFlip} aria-label="Show membership details" />}
      <div className="membership-pass-top">
        <span><IdentificationCard size={19} aria-hidden="true" /> Membership pass</span>
        <span className="membership-pass-status">{status.label}</span>
      </div>
      <button className="membership-card-checkin" type="button" aria-label="Show check-in code" onClick={() => setCheckInOpen(true)}>
        <QrCode size={30} weight="regular" aria-hidden /><span>Check in</span>
      </button>
      <CheckInSheet open={checkInOpen} onClose={() => setCheckInOpen(false)} />
      <div className="membership-pass-main">
        <h2 className="membership-plan-name">{home.planName ?? 'No membership'}</h2>
        {!home.frozen && home.planName && (
          <Link to="/member/renew-membership" className="membership-renew" aria-label={home.expired ? 'Renew membership' : 'Renew or change plan'}>
            Renew <ArrowUpRight size={15} weight="bold" aria-hidden="true" />
          </Link>
        )}
      </div>

      {home.frozen ? (
        <p className="membership-pass-copy">
          You cannot check in or book while it is frozen, and the days you have left are kept for you.
          Ask the front desk to start it again.
        </p>
      ) : term.kind === 'countdown' && termTotal != null && termTotal > 0 && home.daysLeft != null ? (
        <>
          <div className="membership-pass-term">
            <span>
              <strong>{home.daysLeft}</strong>
              {' '}of {termTotal} days left{home.cancelled ? ' · cancelled' : ''}
            </span>
            {home.expiryDate && (
              <span>{home.cancelled ? 'access until' : 'ends'} {shortDate(localDate(home.expiryDate))}</span>
            )}
          </div>

        </>
      ) : term.kind === 'unlimited' ? (
        <p className="membership-pass-copy">Does not expire</p>
      ) : home.expired && home.expiryDate ? (
        <p className="membership-pass-copy">
          Ended {shortDate(localDate(home.expiryDate))} : you cannot check in or book until you renew.
        </p>
      ) : null}

      <div className="membership-credit-holder">
        <span><small>Member</small><strong>{home.fullName}</strong></span>
        {home.expiryDate && <span><small>{home.cancelled ? 'Access until' : home.expired ? 'Expired' : 'Valid until'}</small><strong>{shortDate(localDate(home.expiryDate))}</strong></span>}
        {home.neverExpires && <span><small>Validity</small><strong>No expiry</strong></span>}
      </div>

      {(home.expiringSoon || home.expired) && !home.frozen && !renewalRequest && (
        <p className="membership-pass-copy flex items-start" style={{ gap: 8 }}>
          <Warning size={15} weight="fill" className="flex-none" style={{ marginTop: 1 }} aria-hidden />
          {home.expired ? 'Renew at the front desk. Payment is in cash.'
            : `Only ${home.daysLeft} ${home.daysLeft === 1 ? 'day' : 'days'} left. Renew at the front desk before it ends. Payment is in cash.`}
        </p>
      )}

      {renewalRequest && (
        <Link to="/member/renew-membership" className="membership-renewal-status">
          <PaperPlaneTilt size={15} weight="fill" className="flex-none" aria-hidden />
          <span className="flex-1">Renewal requested{renewalRequest.planName ? ` · ${renewalRequest.planName}` : ''}. The desk knows you are coming</span>
          <CaretRight size={13} aria-hidden />
        </Link>
      )}
    </section>
  );
}


/**
 * Today's pass (owner, 2026-12-04): tap it and it turns over to the details, tap again and it turns back. The card
 * never changes size (owner: "I don't like the card getting bigger"): the front sets the height and the back fits
 * inside it, with only what Today already read: who, when it started and ends, visits this month and this week,
 * and the way to the full Membership page (the one tap the owner asked for, 2026-11-11).
 */
function CardStripe({ home }: { home: MemberHome }) {
  const termTotal = home.startDate && home.expiryDate ? Math.round((localDate(home.expiryDate).getTime() - localDate(home.startDate).getTime()) / 86_400_000) : null;
  return <div className="membership-card-stripe">{termTotal && termTotal > 0 && home.daysLeft != null ? <>
          {termTotal <= 62 ? (
            // One dot a day of the term (2026-12-04): spent days faint, today ringed, the rest bright.
            <div className="membership-days" role="img" aria-label={`${home.daysLeft} of ${termTotal} days left`}
              style={{ '--cols': termTotal <= 31 ? termTotal : Math.ceil(termTotal / 2) } as CSSProperties}>
              {Array.from({ length: termTotal }, (_, i) => {
                const used = termTotal - home.daysLeft!;
                return <i key={i} data-day={i < used ? 'used' : i === used ? 'today' : undefined} />;
              })}
            </div>
          ) : (
            <ProgressBar fraction={home.daysLeft / termTotal} label="Membership term remaining" style={{ marginTop: 8 }} />
          )}
  </> : <span aria-hidden className="membership-stripe-empty" />}</div>;
}

export function FlippingPass({ home, ...rest }: { home: MemberHome } & { [k: `data-${string}`]: unknown }) {
  const [flipped, setFlipped] = useState(false);
  const weekDays = home.weekCheckIns.filter(Boolean).length;
  return (
    <div className="mp-flip" data-flipped={flipped || undefined} {...rest}>
      <div className="mp-flip-inner">
        <MembershipPass home={home} onFlip={() => setFlipped(true)} inert={flipped} />
        <section className="membership-pass mp-back" aria-label="Membership details" data-opens="" inert={!flipped}>
          <button type="button" className="membership-pass-open" onClick={() => setFlipped(false)} aria-label="Show the pass" />
          <div className="membership-pass-top">
            <span className="mp-back-name">{home.fullName}</span>
            <ArrowCounterClockwise size={18} weight="bold" aria-hidden="true" />
          </div>
          <CardStripe home={home} />
          <dl className="mp-back-facts">
            <div><dt>Started</dt><dd>{home.startDate ? shortDate(localDate(home.startDate)) : 'Not set'}</dd></div>
            <div><dt>{home.cancelled ? 'Access until' : home.expired ? 'Ended' : 'Ends'}</dt>
              <dd>{home.neverExpires ? 'Never' : home.expiryDate ? shortDate(localDate(home.expiryDate)) : 'Not set'}</dd></div>
            <div><dt>Visits this month</dt><dd>{home.checkInsThisMonth}</dd></div>
            <div><dt>This week</dt><dd>{weekDays} {weekDays === 1 ? 'day' : 'days'}</dd></div>
          </dl>
          <Link to="/member/membership?tab=membership" className="membership-renewal-status">
            <span className="flex-1">Open membership</span>
            <CaretRight size={13} aria-hidden />
          </Link>
        </section>
      </div>
    </div>
  );
}
