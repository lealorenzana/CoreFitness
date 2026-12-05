import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Copy, ShareNetwork } from '@phosphor-icons/react';
import { Page, PageTitle } from '../components/ui/page';
import { LineRow, NocButton, StatusPill, SeeAll } from '../components/ui/noc';
import { SkeletonList } from '../components/ui/Skeleton';
import { toast } from '../components/ui/Toast';
import { RecordHead, RecordRow, RecordSection } from '../components/account/record';
import { getGymApp } from '../lib/gymApp';
import { myReferralCode, myReferrals, referralLine, referralTerms, type MyReferral, type ReferralTerms } from '../lib/api/referrals';
import './sessions.css';
import './account-settings.css';
import './refer.css';

/**
 * Invite a friend (0125), drawn as a record like Profile (owner, 2026-12-05: no cards).
 *
 * The link is the gym's own join page with this member's code on it. The
 * promise is worded exactly as the database keeps it: the reward arrives when the
 * friend's first payment is recorded at the desk, not when they sign up and
 * not for a free plan, and at most five times a month. The figures come from
 * the gym's point rules; a rule the gym switched off is not promised. A gym that runs no points (0253)
 * promises its own desk reward instead, or nothing, never points.
 */
export default function Refer() {
  const navigate = useNavigate();
  const [code, setCode] = useState<string | null | undefined>(undefined);
  const [slug, setSlug] = useState<string | null>(null);
  const [gym, setGym] = useState<string | null>(null);
  const [unit, setUnit] = useState('points');
  const [list, setList] = useState<MyReferral[]>([]);
  const [terms, setTerms] = useState<ReferralTerms>({ pointsOn: true, referrer: null, friend: null, deskReferrer: null, deskFriend: null });

  useEffect(() => {
    let alive = true;
    void (async () => {
      const [c, app, l, t] = await Promise.all([myReferralCode(), getGymApp(), myReferrals(), referralTerms()]);
      if (!alive) return;
      setCode(c); setSlug(app?.slug ?? null); setGym(app?.gymName ?? null); setUnit(app?.pointsNameShort ?? 'points');
      setList(l); setTerms(t);
    })();
    return () => { alive = false; };
  }, []);

  const shell = (body: React.ReactNode) => (
    <Page className="sessions-page profile-record-page account-settings-page refer-page">
      <PageTitle back hub={false} fallback="/member/rewards" title="Invite a friend" />
      <article className="pr-document" aria-labelledby="pr-doc-title">{body}</article>
    </Page>
  );

  if (code === undefined) return shell(<SkeletonList />);
  if (code === null) {
    return shell(
      <RecordHead kind="Invite a friend" title="Not switched on yet">
        Invitations are not switched on at your gym yet.
      </RecordHead>,
    );
  }

  const link = slug ? `${window.location.origin}/join/${slug}?ref=${code}` : null;
  const share = async () => {
    const text = `Train with me! Join my gym with my code ${code}${link ? `: ${link}` : ''}`;
    try {
      if (navigator.share) { await navigator.share({ text }); return; }
      await navigator.clipboard.writeText(link ?? code);
      toast.success('Link copied. Paste it to your friend.');
    } catch {
      toast.info(`Your code is ${code}`);
    }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(link ?? code);
      toast.success(link ? 'Link copied' : 'Code copied');
    } catch {
      toast.info(`Your code is ${code}`);
    }
  };

  const { pointsOn } = terms;
  const desk = !pointsOn && !!(terms.deskReferrer || terms.deskFriend);
  const rewardsSomething = !!(terms.referrer || terms.friend || desk);
  const paid = list.filter((r) => r.status === 'rewarded');
  const earned = paid.reduce((s, r) => s + (r.points || 0), 0);
  const handed = paid.filter((r) => r.deskGivenAt).length;
  const gymName = gym ?? 'the gym';

  return shell(<>
    <RecordHead kind="Invite a friend" title="Train together">
      {rewardsSomething ? 'Bring a friend to the gym. When they start paying, you both get something for it.' : 'Bring a friend to train with you. Share your link with anyone you would like at the gym.'}
    </RecordHead>

    <RecordSection id="code" number="01" title="Your code">
      <div className="rf-code">
        <strong className="tabular-nums" aria-label={code.split('').join(' ')}>{code}</strong>
        {link && <p className="rf-link">{link}</p>}
      </div>
      <div className="rf-share">
        <NocButton variant="action" icon={<ShareNetwork size={16} />} onClick={() => void share()}>Share my link</NocButton>
        <NocButton variant="ghost" icon={<Copy size={16} />} onClick={() => void copy()}>{link ? 'Copy link' : 'Copy code'}</NocButton>
      </div>
    </RecordSection>

    <RecordSection id="get" number="02" title="What you both get">
      {rewardsSomething ? (
        <dl className="pr-fields rf-fields">
          <RecordRow label="You get" value={pointsOn ? (terms.referrer ? `${terms.referrer} ${unit}` : 'A thank you') : terms.deskReferrer ?? 'A thank you'} />
          {(pointsOn ? terms.friend : terms.deskFriend) && (
            <RecordRow label="Your friend gets" value={pointsOn ? `${terms.friend} welcome ${unit}` : terms.deskFriend} />
          )}
          <RecordRow label="When" value="Their first payment" note="Recorded by the front desk" />
          {desk && <RecordRow label="Where" value="The front desk" note="Ask for it there" />}
          {(pointsOn ? !!terms.referrer : !!terms.deskReferrer) && <RecordRow label="Limit" value="Five friends a month" />}
        </dl>
      ) : (
        <p className="pr-section-note">{gymName === 'the gym' ? 'The gym' : gymName} gives no reward for inviting yet.</p>
      )}
    </RecordSection>

    <RecordSection id="how" number="03" title="How it works">
      <ol className="rf-steps">
        <li><span>1</span><p>Share your link, or tell your friend your code.</p></li>
        <li><span>2</span><p>Your friend joins {gymName} through your link, or types your code when joining.</p></li>
        <li><span>3</span><p>
          {pointsOn && rewardsSomething ? (<>
            When the front desk records their first payment,{terms.referrer ? ` you get ${terms.referrer} ${unit}` : ' you are thanked'}
            {terms.friend ? ` and they get ${terms.friend} welcome ${unit}` : ''}.
          </>) : desk ? (<>
            When the front desk records their first payment,{terms.deskReferrer ? ` you get ${terms.deskReferrer}` : ' you are thanked'}
            {terms.deskFriend ? ` and they get ${terms.deskFriend}` : ''}. Ask for it at the front desk.
          </>) : 'Your friend joins the gym through your link, and the gym sees that you brought them.'}
        </p></li>
      </ol>
    </RecordSection>

    <RecordSection id="friends" number="04" title="Your friends">
      <div className="rf-stats" role="list">
        <div role="listitem"><b className="tabular-nums">{list.length}</b><small>Invited</small></div>
        <div role="listitem"><b className="tabular-nums">{paid.length}</b><small>Paid</small></div>
        {pointsOn
          ? <div role="listitem"><b className="tabular-nums">{earned.toLocaleString('en-PH')}</b><small>{unit.charAt(0).toUpperCase() + unit.slice(1)} earned</small></div>
          : desk && <div role="listitem"><b className="tabular-nums">{handed}</b><small>Handed over</small></div>}
      </div>
      {list.length === 0 ? (
        <p className="pr-section-note">Nobody yet. Share your link to start.</p>
      ) : (
        <div className="rf-list">
          {list.slice(0, 5).map((r, i, shown) => (
            <LineRow key={i} title={r.friendName} last={i === shown.length - 1}
              meta={referralLine(r, pointsOn)}
              action={<StatusPill label={r.status === 'rewarded' ? 'Paid' : 'Joined'} tone={r.status === 'rewarded' ? 'structure' : 'muted'} />} />
          ))}
        </div>
      )}
      {list.length > 5 && <SeeAll label="See all friends you invited" count={list.length} onClick={() => navigate('/member/refer/invited')} />}
    </RecordSection>

    <RecordSection id="know" number="05" title="Good to know">
      <ul className="pr-list">
        {rewardsSomething && <li>Signing up on its own, or a free plan, does not count.</li>}
        {rewardsSomething && <li>Each friend counts once, on their first payment.</li>}
        {pointsOn && terms.referrer && <li>Up to five friends a month earn you {unit}. More are welcome, they just earn nothing extra that month.</li>}
        {desk && terms.deskReferrer && <li>Up to five friends a month earn you a reward.</li>}
        <li>A friend who already uses the app can still name you when they join or move to {gymName}.</li>
        <li>{gymName === 'the gym' ? 'The gym' : gymName} sees who brought each friend.</li>
      </ul>
    </RecordSection>
  </>);
}
