import { useLocation, useNavigate } from 'react-router-dom';
import { Buildings, FileText, PlayCircle, ShieldCheck } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import './membership-page-theme.css';
import { LineRow, SectionHead } from '../components/ui/noc';
import { replayTour } from '../components/tour/Tour';
import { TOURS } from '../lib/tours';
import { useT } from '../lib/i18n';
import { RecordHead, RecordRow, RecordSection } from '../components/account/record';
import { useAssistantAllowed } from '../hooks/useAssistantAllowed';

/** The member support directory uses the same document layout as Profile. */
function MemberHelp() {
  const t = useT();
  const navigate = useNavigate();
  const assistant = useAssistantAllowed();
  const tours = TOURS.filter((tour) => tour.app === 'member');
  return (
    <Page className="member-compact-page profile-record-page">
      <PageTitle
        back
        fallback="/member/more"
        title={t('Help')}
        subtitle={t('Guides, account help and gym support')}
      />
      <article className="pr-document" aria-labelledby="pr-doc-title">
        <RecordHead kind={t('Help & support')} title={t('Find your next step')}>
          {t(
            'Follow a guide, manage your account or contact your gym. Membership and payment questions go to the front desk.',
          )}
        </RecordHead>
        <nav className="pr-index" aria-label={t('Help sections')}>
          <a href="#pr-help-support">{t('Get help')}</a>
          <a href="#pr-help-tasks">{t('Common tasks')}</a>
          <a href="#pr-help-guides">{t('Tours')}</a>
          <a href="#pr-help-policies">{t('Policies')}</a>
        </nav>
        <RecordSection id="help-support" number="01" title={t('Get help')}>
          <dl className="pr-fields">
            <RecordRow
              label={t('Your gym')}
              value={t('Speak with the front desk')}
              note={t('For bookings, payments, membership changes or corrections to a gym record.')}
              actions={[{ label: t('Contact your gym'), to: '/member/settings?section=gym' }]}
            />
            {assistant && (
              <RecordRow
                label={t('In-app help')}
                value={t('Ask the assistant')}
                note={t('Get help finding a feature or understanding how the app works.')}
                actions={[{ label: t('Open assistant'), to: '/member/chatbot' }]}
              />
            )}
          </dl>
        </RecordSection>
        <RecordSection id="help-tasks" number="02" title={t('Common tasks')}>
          <dl className="pr-fields">
            <RecordRow
              label={t('Membership')}
              value={t('Check your plan and renewal details')}
              note={t('Review your membership before asking the desk about a change.')}
              actions={[
                { label: t('View membership'), to: '/member/membership' },
                { label: t('Payment history'), to: '/member/payments' },
              ]}
            />
            <RecordRow
              label={t('Sign-in')}
              value={t('Manage your email, password and linked sign-in')}
              actions={[{ label: t('Sign-in settings'), to: '/member/settings?section=signin' }]}
            />
            <RecordRow
              label={t('Personal details')}
              value={t('Keep your contact information current')}
              note={t('Your profile brings together your personal, training and gym information.')}
              actions={[{ label: t('Open profile'), to: '/member/profile' }]}
            />
            <RecordRow
              label={t('Alerts & data')}
              value={t('Control notifications and review your data')}
              actions={[
                { label: t('Notifications'), to: '/member/settings?section=notifications' },
                { label: t('Download your data'), to: '/member/settings?section=data' },
              ]}
            />
          </dl>
        </RecordSection>
        <RecordSection id="help-guides" number="03" title={t('Guided tours')}>
          <p className="pr-intro">
            {t('Replay a short walkthrough. Each guide opens the screen it explains.')}
          </p>
          <dl className="pr-fields" data-help-tours>
            {tours.map((tour) => (
              <RecordRow
                key={tour.id}
                label={t(tour.name)}
                value={`${tour.steps.length} ${t('steps')}`}
                note={t(tour.steps[0]?.text ?? 'A short walkthrough of this screen.')}
                actions={[
                  {
                    label: t('Replay tour'),
                    onClick: () => {
                      replayTour(tour.id);
                      navigate(tour.path);
                    },
                  },
                ]}
              />
            ))}
          </dl>
          {tours.length === 0 && (
            <p className="pr-intro">
              {t('No tours are available right now. You can still use the links above or contact your gym.')}
            </p>
          )}
        </RecordSection>
        <RecordSection id="help-policies" number="04" title={t('Privacy & policies')}>
          <dl className="pr-fields">
            <RecordRow
              label={t('Terms of service')}
              value={t('Membership rules and agreements')}
              note={t('Read the terms for payments, refunds, freezes and other services.')}
              actions={[{ label: t('Read terms'), to: '/terms' }]}
            />
            <RecordRow
              label={t('Privacy policy')}
              value={t('How your personal information is handled')}
              actions={[{ label: t('Read privacy policy'), to: '/privacy' }]}
            />
            <RecordRow
              label={t('Gym waiver')}
              value={t('Review your gym’s waiver and health declaration')}
              actions={[{ label: t('View waiver'), to: '/member/waiver' }]}
            />
          </dl>
          <div className="pr-end">
            <p>
              {t(
                'For a problem with the app, tell the front desk which screen you were on and what happened. Never share your password or sign-in codes.',
              )}
            </p>
          </div>
        </RecordSection>
      </article>
    </Page>
  );
}

/**
 * Help (guides G4, 2026-10-31) — for members at /member/help (More → Help) and
 * coaches at /trainer/help (You → Help): every tour of this app with Replay,
 * then how to reach the gym, and the terms and privacy.
 */
export default function Help() {
  const t = useT();
  const navigate = useNavigate();
  const coach = useLocation().pathname.startsWith('/trainer');
  const app = coach ? 'coach' : 'member';
  const tours = TOURS.filter((x) => x.app === app);
  const settings = coach ? '/trainer/settings' : '/member/settings';

  if (!coach) return <MemberHelp />;

  return (
    <Page className={coach ? undefined : 'member-compact-page membership-themed-page'}>
      <PageTitle
        back
        fallback={coach ? '/trainer/home' : '/member/home'}
        title={t('Help')}
        subtitle={t('Short tours of each screen, and how to reach your gym')}
      />
      <section
        className={coach ? undefined : 'membership-page-section'}
        aria-label={t('Tours')}
        data-help-tours
      >
        <SectionHead title={t('Tours')} />
        {tours.map((x, i) => (
          <LineRow
            key={x.id}
            icon={PlayCircle}
            tone="act"
            title={t(x.name)}
            meta={`${x.steps.length} ${t('steps')}`}
            action={t('Replay')}
            last={i === tours.length - 1}
            onClick={() => {
              replayTour(x.id);
              navigate(x.path);
            }}
          />
        ))}
      </section>
      <section className={coach ? undefined : 'membership-page-section'} aria-label={t('Your gym')}>
        <SectionHead title={t('Your gym')} />
        <LineRow
          icon={Buildings}
          title={t('Contact your gym')}
          meta={t('Hours, phone and email')}
          onClick={() => navigate(`${settings}?section=gym`)}
        />
        <LineRow
          icon={FileText}
          title={t('Terms of service')}
          meta={t('Refunds, freezes and the rest of the rules')}
          onClick={() => navigate('/terms')}
        />
        <LineRow
          icon={ShieldCheck}
          title={t('Privacy policy')}
          meta={t('How your data is handled')}
          onClick={() => navigate('/privacy')}
          last
        />
      </section>
    </Page>
  );
}
