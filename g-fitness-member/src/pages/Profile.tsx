import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowClockwise, ArrowUpRight } from '@phosphor-icons/react';
import Avatar from '../components/ui/Avatar';
import { SkeletonList } from '../components/ui/Skeleton';
import LogoutChoice from '../components/account/LogoutChoice';
import { Page, PageTitle } from '../components/ui/page';
import { NocButton } from '../components/ui/noc';
import {
  loadMemberProfileRecord,
  PROFILE_MEASUREMENTS,
  type MemberProfileRecord,
  type DatedValue,
} from '../services/memberProfileService';
import { realEmail } from '../lib/api/logins';
import { formatPhone } from '../utils/phone';
import { ageFrom, GENDER_OPTIONS } from '../utils/profileRules';
import { asFocus, FOCUS_LABEL } from '../utils/trainingFocus';
import { ACTIVITY_BY_ID } from '../data/activities';
import { errorMessage } from '../utils/errorMessage';
import { todayKey } from '../utils/dates';
import './sessions.css';
import './profile-record.css';

const stamp = (value: string | null | undefined, time = false) => {
  if (!value) return 'Not recorded';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return 'Not recorded';
  return date.toLocaleDateString('en-PH', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    ...(time ? { hour: 'numeric', minute: '2-digit' } : {}),
  });
};
const clock = (value: string | null | undefined) => {
  if (!value) return null;
  const [h, m] = value.split(':').map(Number);
  return Number.isFinite(h) && Number.isFinite(m)
    ? `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
    : null;
};
const titleCase = (value: string | null | undefined) =>
  value ? value.replace(/_/g, ' ').replace(/^\w/, (c) => c.toUpperCase()) : 'Not set';
const money = (value: number) =>
  new Intl.NumberFormat('en-PH', { style: 'currency', currency: 'PHP', maximumFractionDigits: 2 }).format(
    value,
  );
const numeric = (value: number) => new Intl.NumberFormat('en-PH', { maximumFractionDigits: 2 }).format(value);
const goals: Record<string, string> = {
  'build-muscle': 'Build muscle',
  'lose-weight': 'Lose weight',
  'stay-fit': 'Stay fit',
  flexibility: 'Move better',
  endurance: 'Build endurance',
};
const rhythms: Record<string, string> = {
  '1': '1 day per week',
  '2-3': '2–3 days per week',
  '4-5': '4–5 days per week',
  '6-7': '6–7 days per week',
};
const days = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const index = [
  ['personal', 'Personal'],
  ['body', 'Body'],
  ['training', 'Training'],
  ['membership', 'Membership'],
  ['activity', 'Activity'],
  ['gym', 'Gym'],
  ['account', 'Account'],
];
type Action = { label: string; to: string };
function Row({
  label,
  value,
  note,
  actions = [],
}: {
  label: string;
  value: ReactNode;
  note?: ReactNode;
  actions?: Action[];
}) {
  return (
    <div className="pr-row">
      <dt>{label}</dt>
      <dd>
        <span className="pr-value">
          {value ?? 'Not recorded'}
          {note && <small>{note}</small>}
        </span>
        {actions.length > 0 && (
          <span className="pr-actions">
            {actions.map((a) => (
              <Link key={a.label} to={a.to}>
                {a.label}
                <ArrowUpRight size={12} aria-hidden />
              </Link>
            ))}
          </span>
        )}
      </dd>
    </div>
  );
}
function Section({
  id,
  number,
  title,
  action,
  children,
}: {
  id: string;
  number: string;
  title: string;
  action?: Action;
  children: ReactNode;
}) {
  return (
    <section className="pr-section" aria-labelledby={`pr-${id}-title`} id={`pr-${id}`}>
      <div className="pr-section-head">
        <h2 id={`pr-${id}-title`} tabIndex={-1}>
          <span>Section {number}</span>
          {title}
        </h2>
        {action && (
          <Link className="pr-link" to={action.to}>
            {action.label}
            <ArrowUpRight size={13} aria-hidden />
          </Link>
        )}
      </div>
      {children}
    </section>
  );
}
function ReadError({ label, retry }: { label: string; retry: () => void }) {
  return (
    <div className="pr-read-error" role="status">
      <p>{label} could not be loaded.</p>
      <button type="button" onClick={retry}>
        <ArrowClockwise size={14} aria-hidden />
        Try again
      </button>
    </div>
  );
}
function Reading({ reading, unit }: { reading: DatedValue | null; unit: string }) {
  return <>{reading ? `${numeric(reading.value)}${unit === '%' ? '' : ' '}${unit}` : 'Not recorded'}</>;
}

/** One formal, live member record. A failed section never masquerades as an empty one. */
export default function Profile() {
  const navigate = useNavigate();
  const [record, setRecord] = useState<MemberProfileRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [showLogoutConfirm, setShowLogoutConfirm] = useState(false);
  useEffect(() => {
    let alive = true;
    void loadMemberProfileRecord()
      .then((value) => {
        if (alive) setRecord(value);
      })
      .catch((err) => {
        if (alive) setError(errorMessage(err, 'Your profile could not be loaded.'));
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [reload]);
  const retry = () => {
    setError(null);
    setLoading(true);
    setReload((n) => n + 1);
  };
  const member = record?.member.data;
  const membership = record?.membership.data;
  const plan = membership?.membership_plans;
  const gym = record?.gym.data;
  const email = realEmail(record?.email);
  const name = record ? `${record.profile.first_name} ${record.profile.last_name}`.trim() : '';
  const weight = record?.body.data?.readings.weight_kg;
  const weightToday = weight?.date === record?.body.data?.today ? weight : null;
  const phase = asFocus(member?.training_focus);
  const age = member?.date_of_birth ? ageFrom(member.date_of_birth) : null;
  const status =
    membership?.status === 'active' &&
    !membership.never_expires &&
    membership.expiry_date &&
    membership.expiry_date < todayKey()
      ? 'expired'
      : membership?.status;
  const membershipState = titleCase(status);

  return (
    <Page className="sessions-page profile-record-page">
      <PageTitle back hub={false} fallback="/member/membership" title="Profile" />
      {loading ? (
        <SkeletonList />
      ) : error || !record ? (
        <div className="pr-read-error" role="alert">
          <p>{error ?? 'Your profile is unavailable.'}</p>
          <button type="button" onClick={retry}>
            Try again
          </button>
        </div>
      ) : (
        <article className="pr-document" aria-labelledby="pr-name">
          <header className="pr-head">
            <p className="pr-kind">Member profile & gym record</p>
            <div className="pr-identity">
              <Avatar name={name} photoUrl={record.profile.photo_url} size={60} zoom={false} />
              <div>
                <h2 id="pr-name">{name}</h2>
                <p>{record.gymContext?.gymName ?? gym?.gym_name ?? 'Gym information unavailable'}</p>
                {!record.membership.failed && membership && (
                  <p className="pr-membership-line">
                    {plan?.name ?? 'Membership'}
                    <span aria-hidden> · </span>
                    {membershipState}
                  </p>
                )}
              </div>
              <Link className="pr-edit" to="/member/profile/edit">
                Edit profile
              </Link>
            </div>
            <p className="pr-intro">
              Your personal details, measurements, membership and gym information in one place.
            </p>
          </header>
          <nav className="pr-index" aria-label="Profile sections">
            {index.map(([id, label]) => (
              <a
                key={id}
                href={`#pr-${id}`}
                onClick={(e) => {
                  e.preventDefault();
                  const el = document.getElementById(`pr-${id}-title`);
                  el?.scrollIntoView({ block: 'start', behavior: 'instant' });
                  el?.focus({ preventScroll: true });
                }}
              >
                {label}
              </a>
            ))}
          </nav>
          <Section
            id="personal"
            number="01"
            title="Personal & contact details"
            action={{ label: 'Edit details', to: '/member/profile/edit' }}
          >
            <dl className="pr-fields">
              <Row label="Full name" value={name} />
              <Row
                label="Username"
                value={
                  record.login.failed || !record.login.data
                    ? 'Unavailable'
                    : record.login.data.username
                      ? `@${record.login.data.username}`
                      : 'Not added'
                }
                actions={[
                  {
                    label: record.login.data?.username ? 'Change username' : 'Add username',
                    to: '/member/username',
                  },
                ]}
              />
              <Row
                label="Email address"
                value={email ?? 'No email linked'}
                note={!email ? 'An email lets you recover your password.' : undefined}
                actions={[{ label: email ? 'Change email' : 'Link an email', to: '/member/change-email' }]}
              />
              <Row
                label="Linked sign-in"
                value={
                  !record.linkedGoogle.known
                    ? 'Could not verify linked accounts'
                    : record.linkedGoogle.linked
                      ? record.linkedGoogle.email
                        ? `Google · ${record.linkedGoogle.email}`
                        : 'Google linked'
                      : 'No Google email linked'
                }
                note="Link a Google email to sign in to this same account."
                actions={[
                  {
                    label: record.linkedGoogle.linked ? 'Manage linked email' : 'Link email',
                    to: '/member/settings?section=signin',
                  },
                ]}
              />
              <Row
                label="Phone number"
                value={record.profile.phone ? formatPhone(record.profile.phone) : 'Not added'}
                actions={[
                  {
                    label: record.profile.phone ? 'Change phone' : 'Add phone',
                    to: '/member/profile/edit?field=phone',
                  },
                ]}
              />
              {record.member.failed ? null : (
                <>
                  <Row
                    label="Date of birth"
                    value={stamp(member?.date_of_birth)}
                    note={age != null && age >= 0 ? `${age} years old` : undefined}
                  />
                  <Row
                    label="Gender"
                    value={
                      GENDER_OPTIONS.find((g) => g.value === member?.gender)?.label ??
                      member?.gender ??
                      'Not set'
                    }
                  />
                  <Row label="Address" value={member?.address || 'Not added'} />
                </>
              )}
              <Row label="Account created" value={stamp(record.profile.created_at)} />
            </dl>
            {record.member.failed ? (
              <ReadError label="Birth date, address and emergency details" retry={retry} />
            ) : (
              <div className="pr-subsection">
                <h3>Emergency contact</h3>
                <dl className="pr-fields">
                  <Row label="Contact name" value={member?.emergency_contact_name || 'Not added'} />
                  <Row label="Relationship" value={member?.emergency_contact_relationship || 'Not set'} />
                  <Row
                    label="Contact phone"
                    value={
                      member?.emergency_contact_phone
                        ? formatPhone(member.emergency_contact_phone)
                        : 'Not added'
                    }
                  />
                </dl>
              </div>
            )}
          </Section>
          <Section
            id="body"
            number="02"
            title="Body & measurements"
            action={{ label: 'Log a reading', to: '/member/body?log=1' }}
          >
            <p className="pr-section-note">
              Each value keeps its measurement date. An older reading is not a measurement for today.
            </p>
            {record.body.failed ? (
              <ReadError label="Your body readings" retry={retry} />
            ) : (
              <>
                <dl className="pr-fields">
                  <Row
                    label="Weight today"
                    value={
                      weightToday ? <Reading reading={weightToday} unit="kg" /> : 'No weight logged today'
                    }
                    note={stamp(record.body.data.today)}
                    actions={[
                      { label: weightToday ? 'Update today' : 'Log today', to: '/member/body?log=1' },
                    ]}
                  />
                </dl>
                <div className="pr-measurements">
                  <dl className="pr-fields">
                    {PROFILE_MEASUREMENTS.map(([key, label, unit]) => {
                      const reading = record.body.data?.readings[key] ?? null;
                      return (
                        <Row
                          key={key}
                          label={key === 'weight_kg' ? 'Latest weight' : label}
                          value={<Reading reading={reading} unit={unit} />}
                          note={reading ? `Measured ${stamp(reading.date)}` : undefined}
                        />
                      );
                    })}
                    <Row
                      label="BMI"
                      value={record.body.data.bmi ? numeric(record.body.data.bmi.value) : 'Not available'}
                      note={
                        record.body.data.bmi
                          ? `Weight and height recorded together on ${stamp(record.body.data.bmi.date)}`
                          : 'Needs weight and height from the same reading.'
                      }
                    />
                  </dl>
                </div>
                <Link className="pr-link" to="/member/progress/readings">
                  View measurement history
                  <ArrowUpRight size={13} aria-hidden />
                </Link>
              </>
            )}
          </Section>
          <Section
            id="training"
            number="03"
            title="Training preferences"
            action={{ label: 'Update preferences', to: '/onboarding' }}
          >
            <dl className="pr-fields">
              <Row
                label="Goals"
                value={
                  record.preferences.goals.length
                    ? record.preferences.goals.map((g) => goals[g] ?? titleCase(g)).join(' · ')
                    : 'Not set'
                }
              />
              <Row
                label="Weekly rhythm"
                value={
                  record.preferences.schedule
                    ? (rhythms[record.preferences.schedule] ?? record.preferences.schedule)
                    : 'Not set'
                }
                note="A preference, not a booking."
              />
              {!record.member.failed && (
                <>
                  <Row label="Experience" value={titleCase(member?.experience_level)} />
                  <Row
                    label="Training focus"
                    value={phase ? FOCUS_LABEL[phase] : 'Not set'}
                    actions={[{ label: 'Manage body progress', to: '/member/body' }]}
                  />
                  <Row
                    label="Activities"
                    value={
                      member?.interests?.length
                        ? member.interests.map((id) => ACTIVITY_BY_ID.get(id)?.label ?? id).join(' · ')
                        : 'Not set'
                    }
                  />
                </>
              )}
            </dl>
            {record.member.failed && <ReadError label="Your experience and activities" retry={retry} />}
          </Section>
          <Section
            id="membership"
            number="04"
            title="Membership & payments"
            action={{ label: 'Manage membership', to: '/member/membership' }}
          >
            {record.membership.failed ? (
              <ReadError label="Your membership" retry={retry} />
            ) : membership ? (
              <dl className="pr-fields">
                <Row label="Current plan" value={plan?.name ?? 'Plan details unavailable'} />
                <Row label="Membership status" value={membershipState} />
                <Row
                  label="Gym account access"
                  value={record.gymContext ? titleCase(record.gymContext.status) : 'Unavailable'}
                />
                <Row label="Plan started" value={stamp(membership.start_date)} />
                <Row
                  label="Valid until"
                  value={
                    membership.never_expires
                      ? 'No expiry'
                      : membership.expiry_date
                        ? stamp(membership.expiry_date)
                        : 'Not activated'
                  }
                />
                {membership.frozen_at && <Row label="Frozen since" value={stamp(membership.frozen_at)} />}
                {plan && (
                  <>
                    <Row
                      label="Plan price"
                      value={money(plan.price)}
                      note={
                        plan.duration_days == null
                          ? 'Plan has no fixed term'
                          : `For ${plan.duration_days} days`
                      }
                    />
                    <Row
                      label="Class access"
                      value={
                        plan.can_book_classes
                          ? plan.class_bookings_per_week == null
                            ? 'Included; no weekly plan limit'
                            : `Up to ${plan.class_bookings_per_week} bookings per week`
                          : 'Not included in this plan'
                      }
                    />
                    <Row
                      label="Coach sessions"
                      value={
                        plan.can_book_pt
                          ? plan.pt_sessions_per_month == null
                            ? 'Included; no monthly plan limit'
                            : `Up to ${plan.pt_sessions_per_month} sessions per month`
                          : 'Not included in this plan'
                      }
                    />
                  </>
                )}
              </dl>
            ) : (
              <p className="pr-section-note">
                No membership record is available. Ask the front desk about your plan.
              </p>
            )}
            {record.payment.failed ? (
              <ReadError label="Your last payment" retry={retry} />
            ) : (
              <dl className="pr-fields">
                <Row
                  label="Last completed payment"
                  value={
                    record.payment.data ? money(record.payment.data.amount) : 'No completed payments recorded'
                  }
                  note={
                    record.payment.data
                      ? `${stamp(record.payment.data.paid_on)} · ${titleCase(record.payment.data.method)}`
                      : undefined
                  }
                  actions={[{ label: 'Payment history', to: '/member/payments' }]}
                />
              </dl>
            )}
          </Section>
          <Section id="activity" number="05" title="Gym & workout activity">
            {record.activity.failed ? (
              <ReadError label="Your attendance and workouts" retry={retry} />
            ) : (
              <dl className="pr-fields">
                <Row
                  label="Recorded visits"
                  value={
                    record.activity.data.visits == null
                      ? 'Count unavailable'
                      : record.activity.data.visits.toLocaleString('en-PH')
                  }
                  actions={[{ label: 'Visit history', to: '/member/visits' }]}
                />
                <Row
                  label="Last check-in"
                  value={
                    record.activity.data.lastVisit
                      ? stamp(record.activity.data.lastVisit, true)
                      : 'No visits recorded'
                  }
                />
                <Row
                  label="Logged workouts"
                  value={
                    record.activity.data.workouts == null
                      ? 'Count unavailable'
                      : record.activity.data.workouts.toLocaleString('en-PH')
                  }
                  actions={[{ label: 'Workout history', to: '/member/workout-history' }]}
                />
                <Row
                  label="Last workout"
                  value={
                    record.activity.data.lastWorkout?.activity ||
                    (record.activity.data.lastWorkout ? 'Workout' : 'No workouts logged')
                  }
                  note={
                    record.activity.data.lastWorkout
                      ? `${stamp(record.activity.data.lastWorkout.performed_on)}${record.activity.data.lastWorkout.duration_minutes != null ? ` · ${record.activity.data.lastWorkout.duration_minutes} min` : ''}`
                      : undefined
                  }
                />
              </dl>
            )}
          </Section>
          <Section
            id="gym"
            number="06"
            title="Your gym information"
            action={{ label: 'Schedule & hours', to: '/member/week' }}
          >
            <dl className="pr-fields">
              <Row label="Home gym" value={record.gymContext?.gymName ?? gym?.gym_name ?? 'Unavailable'} />
            </dl>
            {record.gym.failed ? (
              <ReadError label="Gym contact details" retry={retry} />
            ) : (
              <dl className="pr-fields">
                <Row label="Gym address" value={gym?.address || 'Not published'} />
                <Row
                  label="Gym phone"
                  value={
                    gym?.phone ? (
                      <a className="pr-contact-link" href={`tel:${gym.phone.replace(/[^+\d]/g, '')}`}>
                        {formatPhone(gym.phone)}
                      </a>
                    ) : (
                      'Not published'
                    )
                  }
                />
                <Row
                  label="Gym email"
                  value={
                    gym?.email ? (
                      <a className="pr-contact-link" href={`mailto:${gym.email}`}>
                        {gym.email}
                      </a>
                    ) : (
                      'Not published'
                    )
                  }
                />
                <Row
                  label="Standard hours"
                  value={
                    gym?.opening_time && gym.closing_time
                      ? `${clock(gym.opening_time)} – ${clock(gym.closing_time)}`
                      : 'Not published'
                  }
                  note="Check the schedule for closed dates and changes."
                />
              </dl>
            )}
            {record.hours.failed ? (
              <ReadError label="Membership-specific hours" retry={retry} />
            ) : (
              record.hours.data.length > 0 && (
                <div className="pr-subsection">
                  <h3>Membership-specific hours</h3>
                  <dl className="pr-fields">
                    {record.hours.data.map((window) => (
                      <Row
                        key={window.id}
                        label={window.label}
                        value={`${window.days.length === 7 ? 'Every day' : window.days.map((d) => days[d]).join(', ')} · ${clock(window.starts)} – ${clock(window.ends)}`}
                        note={
                          window.open_to_you ? 'Open to your membership' : 'Restricted for your membership'
                        }
                      />
                    ))}
                  </dl>
                </div>
              )
            )}
          </Section>
          <Section id="account" number="07" title="Account, privacy & documents">
            <dl className="pr-fields">
              <Row
                label="Password"
                value="Manage your sign-in password"
                actions={[{ label: 'Change password', to: '/member/change-password' }]}
              />
              <Row
                label="Notifications & privacy"
                value="Alerts, trainer sharing and assistant access"
                actions={[{ label: 'Settings', to: '/member/settings' }]}
              />
              <Row
                label="Your data"
                value="Review and download your records"
                actions={[{ label: 'Review data', to: '/member/settings?section=data' }]}
              />
              {!record.member.failed && (
                <Row
                  label="Signup agreement"
                  value={
                    member?.terms_accepted_at
                      ? `Accepted ${stamp(member.terms_accepted_at)}`
                      : 'No digital acceptance on record'
                  }
                  note="Current terms and privacy are available from Settings."
                />
              )}
            </dl>
            {record.waiver.failed ? (
              <ReadError label="Your waiver status" retry={retry} />
            ) : (
              <dl className="pr-fields">
                <Row
                  label="Gym waiver"
                  value={
                    !record.waiver.data
                      ? 'No waiver published'
                      : record.waiver.data.acceptedAt
                        ? 'Signed'
                        : 'Not signed'
                  }
                  note={
                    record.waiver.data?.acceptedAt
                      ? `Signed ${stamp(record.waiver.data.acceptedAt)} · Version ${record.waiver.data.version}`
                      : undefined
                  }
                  actions={[{ label: 'View waiver', to: '/member/waiver' }]}
                />
              </dl>
            )}
            <div className="pr-end">
              <p>
                Keep your contact and emergency details current. Ask the front desk to correct a membership,
                payment or visit record.
              </p>
              <NocButton variant="ghost" onClick={() => setShowLogoutConfirm(true)}>
                Log out
              </NocButton>
            </div>
          </Section>
        </article>
      )}
      <LogoutChoice
        open={showLogoutConfirm}
        onClose={() => setShowLogoutConfirm(false)}
        onDone={() => navigate('/')}
      />
    </Page>
  );
}
