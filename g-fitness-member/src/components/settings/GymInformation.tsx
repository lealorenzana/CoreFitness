import { Link } from 'react-router-dom';
import { RecordHead, RecordRow, RecordSection } from '../account/record';
import type { GymSettingsRow } from '../../lib/api/settings';
import { useT } from '../../lib/i18n';
const dialable = (phone: string) => (phone.trim().startsWith('+') ? '+' : '') + phone.replace(/[^0-9]/g, '');

export default function GymInformation({
  gym,
  hours,
  loading,
  error,
  retry,
  version,
}: {
  gym: GymSettingsRow | null;
  hours: string | null;
  loading: boolean;
  error: string | null;
  retry: () => void;
  version: string;
}) {
  const t = useT();
  return (
    <article className="pr-document" aria-labelledby="pr-doc-title">
      <RecordHead kind={t('Your gym')} title={gym?.gym_name || t('Gym information')}>
        {t('Opening hours, location and ways to reach your front desk.')}
      </RecordHead>
      {loading ? (
        <p className="pr-intro" role="status">
          {t('Loading gym details…')}
        </p>
      ) : error ? (
        <div className="pr-read-error" role="alert">
          <p>{error}</p>
          <button type="button" onClick={retry}>
            {t('Try again')}
          </button>
        </div>
      ) : (
        <>
          {!gym && (
            <p className="pr-intro">
              {t(
                'Your gym has not published its details yet. Ask the front desk for opening hours and contact information.',
              )}
            </p>
          )}
          <RecordSection id="gym-visit" number="01" title={t('Plan your visit')}>
            <dl className="pr-fields">
              <RecordRow
                label={t('Standard hours')}
                value={hours || t('Not published')}
                note={t(
                  'Hours can change on holidays or special dates. Check with the gym before making a special trip.',
                )}
              />
              <RecordRow
                label={t('Address')}
                value={
                  gym?.address ? (
                    <a
                      className="pr-contact-link"
                      href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${gym.gym_name} ${gym.address}`)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {gym.address}
                    </a>
                  ) : (
                    t('Not published')
                  )
                }
                note={gym?.address ? t('Open this location in Maps.') : undefined}
              />
            </dl>
          </RecordSection>
          <RecordSection id="gym-contact" number="02" title={t('Contact the front desk')}>
            <p className="pr-intro">
              {t('Ask about bookings, membership changes, payments or a record that needs correcting.')}
            </p>
            <dl className="pr-fields">
              <RecordRow
                label={t('Phone')}
                value={
                  gym?.phone ? (
                    <a className="pr-contact-link" href={`tel:${dialable(gym.phone)}`} onClick={() => { void navigator.clipboard?.writeText(gym.phone ?? '').catch(() => undefined); }}>
                      {gym.phone}
                    </a>
                  ) : (
                    t('Not published')
                  )
                }
                note={
                  gym?.phone
                    ? t('Tap the number to call your gym.')
                    : t('Ask the front desk for its contact number.')
                }
              />
              <RecordRow
                label={t('Email')}
                value={
                  gym?.email ? (
                    <a className="pr-contact-link" href={`mailto:${gym.email}`}>
                      {gym.email}
                    </a>
                  ) : (
                    t('Not published')
                  )
                }
                note={gym?.email ? t('Tap the address to write an email.') : undefined}
              />
            </dl>
          </RecordSection>
          <RecordSection id="gym-app" number="03" title={t('App & documents')}>
            <dl className="pr-fields">
              <RecordRow label={t('App')} value="Core Fitness" note={`${t('Version')} ${version}`} />
              <RecordRow
                label={t('Support')}
                value={t('Guides and common account tasks')}
                actions={[{ label: t('Open Help'), to: '/member/help' }]}
              />
              <RecordRow
                label={t('Gym agreement')}
                value={t('Your gym’s waiver and health declaration')}
                actions={[{ label: t('View waiver'), to: '/member/waiver' }]}
              />
            </dl>
            <div className="pr-end">
              <p>
                {t(
                  'Contact details are provided by your gym. Tell the front desk if something here is out of date.',
                )}{' '}
                <Link className="pr-contact-link" to="/member/profile?section=gym">
                  {t('View your gym record')}
                </Link>
              </p>
            </div>
          </RecordSection>
        </>
      )}
    </article>
  );
}
