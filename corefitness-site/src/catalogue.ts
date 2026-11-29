import type { IconName } from './Icon';

/**
 * Everything inside Core Fitness, by who it serves — the list a gym owner reads
 * to see what they get. Each line is something the apps do today (CLAUDE.md
 * and docs/MIGRATION_STATUS.md are the record); nothing here is a roadmap.
 * When a feature ships, add its line here in the same commit.
 */
export interface CatalogueGroup { id: string; icon: IconName; title: string; lede: string; items: [string, string][] }

export const CATALOGUE: CatalogueGroup[] = [
  {
    id: 'desk', icon: 'desk', title: 'Front desk and money',
    lede: 'The counter, the drawer and the rules behind them.',
    items: [
      ['Members and memberships', 'Plans you price, renewals that run on from the end date, and members archived, never deleted.'],
      ['Payments with receipts', 'Cash at the desk with a receipt number that can never repeat, and a drawer that closes out each day.'],
      ['Paid in the app', 'QRPh, GCash, Maya or card through your own PayMongo account. Renewals and coaching are recorded the moment they are paid.'],
      ['Reference payments', 'Members can also send a GCash or bank reference with a screenshot; the desk confirms it, and a reference is claimed only once.'],
      ['Freeze, cancel and refunds', 'Members ask with a reason; refunds follow your tiers and never fall below pro-rata for the unused term.'],
      ['Walk-ins and day passes', 'Guests pay for a day or a 5- or 10-visit pack by phone number, or buy a day pass in the app. They are never counted as members.'],
      ['The shop', 'Products and prices you set, stock that only moves through sales and counts, same-day voids before the drawer closes.'],
      ['Orders from the app', 'Members reserve or pay for products in the app and pick them up at the desk. Stock moves only once the payment is confirmed.'],
      ['Waivers and health check', 'Waivers signed in the app, each signature pointing at the exact words shown, and a fixed PAR-Q that refers, never blocks.'],
    ],
  },
  {
    id: 'door', icon: 'qr', title: 'At the door',
    lede: 'Getting people in, fast, and knowing who came.',
    items: [
      ['QR check-in', 'Members show a code; the desk scans it with any camera, even on a Windows laptop.'],
      ['A self-service kiosk', 'A tablet by the door where members check themselves in, under the same rules as the desk.'],
      ['Members pick their activity', 'Gym floor, a class, cardio: members tap it on their QR screen, can make it their usual, and the desk’s own tag still wins.'],
      ['Coaches check in too', 'If you switch it on, each coach gets a QR in their app; you see who came in and when. It never counts as a member visit.'],
      ['The lobby TV', 'Today’s classes and announcements on a screen in the gym, never anyone’s private messages.'],
      ['Attendance history', 'Every visit, searchable by day and member, with who is at risk of drifting away.'],
    ],
  },
  {
    id: 'classes', icon: 'calendar', title: 'Personal training',
    lede: 'Single sessions and monthly packages, decided the way your gym decides. And classes, if you run them.',
    items: [
      ['Single sessions', 'Booked against each coach’s own hours, with clash checks on both sides.'],
      ['Monthly packages', 'The member asks, the coach offers or the desk assigns. Included in a plan, priced by the gym, or paid straight to the coach.'],
      ['One page for the desk', 'What to decide, every session and every package, on one Personal training page.'],
      ['Approvals your way', 'Instant, the coach, the desk, both, or switched off.'],
      ['Cancellations with reasons', 'Your reasons, your limits, and a record of who cancelled and why.'],
      ['Weekly repeats', 'A booking repeats every week, for a number of weeks or until stopped. Members, coaches or the desk set it, as you choose.'],
      ['No-shows and late cancels', 'Your cut-off per kind, who came marked by check-in or by hand, and what follows: a message, the plan count, or a booking pause. Never points.'],
      ['Classes when you want them', 'Switch classes on and get a timetable that generates itself, waitlists and seat counts.'],
    ],
  },
  {
    id: 'coaches', icon: 'message', title: 'Coaches',
    lede: 'A coach’s app that feels like their own space. Built like a chat app, made for training.',
    items: [
      ['A chat-style coach app', 'Everyone a coach trains in one list, a chat with each, and the coach’s status: Available, Away or On leave.'],
      ['A place per package', 'Chat, workouts and check-ins members turn in, their progress, and a queue of what is waiting for a comment.'],
      ['Their week in one view', 'Requests to decide, the week’s sessions and the hours members can book.'],
      ['Programs that build', 'Weeks that get harder on their own (more weight, reps, sets or seconds), with a lighter week every few.'],
      ['Routines a coach can edit', 'Every edit keeps the earlier version, and the member can restore it.'],
      ['Stand-ins', 'When a coach is on leave, their members pick who covers.'],
      ['Credentials checked', 'Certificates with issuer and dates; only ones still in date are shown to members.'],
    ],
  },
  {
    id: 'members', icon: 'phone', title: 'The member’s app',
    lede: 'An app members actually install: on Android, and from the browser on iPhone.',
    items: [
      ['One app, three tabs', 'Today is what is next, Train holds their workouts and their coach, You holds their level, progress and membership.'],
      ['Today', 'Their membership, next session, streak and what the gym wants them to know, on one screen.'],
      ['Workouts, routines and programs', 'A player that logs every set, even with no signal, and finds their personal records itself.'],
      ['Progress', 'Body readings, records and a weekly streak that counts training days.'],
      ['Private progress photos', 'Only the member, and the coaches they choose, can ever see them. Not even the gym owner.'],
      ['Where it is in the gym', 'Your equipment list, and each exercise saying where in the gym to find its machine.'],
      ['Find a gym on a map', 'New members find your gym by distance, see how it lets people join, and get directions.'],
      ['Sign in with Google', 'For members and coaches, linked to the account the gym made.'],
      ['English and Filipino', 'Every screen, in the language each member picks.'],
    ],
  },
  {
    id: 'ai', icon: 'sparkle', title: 'The AI assistant',
    lede: 'A real Claude model, on the plans you choose. Careful by design.',
    items: [
      ['Builds and adjusts training', 'Routines, multi-week programs, weekly schedules, bookings and logged workouts.'],
      ['Nothing changes until Apply', 'Every proposal is a card the member accepts or discards, and every change can be undone.'],
      ['Knows your gym', 'Hours, plans, classes and house rules come only from your settings, never guessed.'],
      ['Safe on purpose', 'A stated injury gets a referral to a person, never a changed exercise; no calorie or macro targets.'],
      ['Limits you set', 'Daily and monthly limits, an estimate of the cost, and top-ups when you need more.'],
    ],
  },
  {
    id: 'loyalty', icon: 'star', title: 'Keeping them coming',
    lede: 'Reasons to come back, with rules nobody can fake from a phone.',
    items: [
      ['Points and rewards', 'Earned for visits and records, spent on rewards your desk hands over.'],
      ['Badges and streaks', 'Milestones the database decides, and a weekly streak with a frozen week that never breaks it.'],
      ['Challenges and quests', 'Monthly challenges and weekly quests, with points and rewards in one place.'],

      ['Invite a friend', 'Both sides are rewarded only when the friend actually pays.'],
      ['Win-back messages', 'Members drifting away are spotted early, with at most one automatic message a month.'],
    ],
  },
  {
    id: 'owner', icon: 'brush', title: 'For the owner',
    lede: 'Your gym, your rules, your look, and the numbers to run it.',
    items: [
      ['Dashboard and reports', 'Revenue, attendance, retention and who is at risk. Zero when there is nothing, never a guess.'],
      ['Notifications in one place', 'What needs you now, and every message sent to you, read and unread.'],
      ['Announcements', 'To everyone, the free tier, paying members or chosen plans.'],
      ['A gym chat', 'One group chat for your whole gym, if you switch it on. You can remove a message, stop someone posting, or make it announcements-only.'],
      ['Reels', 'Short videos for your members: paste a YouTube, TikTok, Facebook or Instagram link, or upload your own.'],
      ['Staff permissions', 'Choose which areas each front-desk account may touch, enforced by the database.'],
      ['Activity log', 'Everything staff did, and when, written by the system itself.'],
      ['Your brand', 'Your logo, your two colours, even your own words for members, coaches and classes.'],
      ['Switch off what you don’t run', '25 switches. No shop, no classes? Members never see them.'],
      ['Joining rules', 'Open, by code or link, or desk-only; a minimum age, with guardian consent under 18, and a printable join poster.'],
      ['Equipment register', 'What you have, where it is, and members reporting what needs repair.'],
    ],
  },
  {
    id: 'trust', icon: 'shield', title: 'Trust and privacy',
    lede: 'Built for the Data Privacy Act from the database up.',
    items: [
      ['Every gym walled off', 'One gym can never see another’s members. It is enforced in the database and tested on every change.'],
      ['Support only when you say', 'Core Fitness looks inside only when you grant access: read-only, for a few hours.'],
      ['A data processing agreement', 'You are the controller under RA 10173; Core Fitness is your processor, in writing.'],
      ['Versioned terms', 'Members agree to dated Terms, Privacy and house rules, and you can see which version each signed.'],
      ['Their data, theirs to take', 'Members can export what the gym holds about them.'],
      ['Answers with sources', 'The assistant reads your gym’s Terms, waiver, house rules and the app’s guides before it answers, and links the part it read.'],
      ['Documents read for you', 'When you apply, each business document is read as you attach it: the expiry fills itself in, and anything that does not match is flagged for the person who checks it.'],
    ],
  },
];

export const FEATURE_COUNT = CATALOGUE.reduce((n, g) => n + g.items.length, 0);

/**
 * Where each feature lives (2026-11-21): shown when a row is opened. `gym` = the gym app (owner and desk, incl.
 * the kiosk and lobby TV screens), `coach` = the coach side of the phone app, `member` = the member app,
 * `built` = enforced underneath, with no screen of its own. Keyed by title; a title missing here shows no tags,
 * never a guess. Add a line when a feature ships (with its line in CATALOGUE above).
 */
export type Where = 'gym' | 'coach' | 'member' | 'built';
export const WHERE_LABEL: Record<Where, string> = { gym: 'Gym app', coach: 'Coach app', member: 'Member app', built: 'Built in' };
export const WHERE: Record<string, Where[]> = {
  'Members and memberships': ['gym', 'member'],
  'Payments with receipts': ['gym'],
  'Paid in the app': ['member', 'gym'],
  'Reference payments': ['member', 'gym'],
  'Freeze, cancel and refunds': ['member', 'gym'],
  'Walk-ins and day passes': ['gym', 'member'],
  'The shop': ['gym'],
  'Orders from the app': ['member', 'gym'],
  'Waivers and health check': ['member', 'gym'],
  'QR check-in': ['member', 'gym'],
  'A self-service kiosk': ['gym'],
  'Members pick their activity': ['member', 'gym'],
  'Coaches check in too': ['coach', 'gym'],
  'The lobby TV': ['gym'],
  'Attendance history': ['gym'],
  'Single sessions': ['member', 'coach', 'gym'],
  'Monthly packages': ['member', 'coach', 'gym'],
  'One page for the desk': ['gym'],
  'Approvals your way': ['gym', 'coach'],
  'Cancellations with reasons': ['member', 'coach', 'gym'],
  'Weekly repeats': ['member', 'coach', 'gym'],
  'No-shows and late cancels': ['gym', 'member'],
  'Classes when you want them': ['gym', 'coach', 'member'],
  'A chat-style coach app': ['coach'],
  'A place per package': ['coach', 'member'],
  'Their week in one view': ['coach'],
  'Programs that build': ['coach', 'member'],
  'Routines a coach can edit': ['coach', 'member'],
  'Stand-ins': ['member', 'coach'],
  'Credentials checked': ['gym', 'member'],
  'One app, three tabs': ['member'],
  'Today': ['member'],
  'Workouts, routines and programs': ['member'],
  'Progress': ['member'],
  'Private progress photos': ['member', 'coach'],
  'Where it is in the gym': ['member', 'gym'],
  'Find a gym on a map': ['member'],
  'Sign in with Google': ['member', 'coach'],
  'English and Filipino': ['member', 'coach'],
  'Builds and adjusts training': ['member'],
  'Nothing changes until Apply': ['member'],
  'Knows your gym': ['member', 'gym'],
  'Safe on purpose': ['member'],
  'Limits you set': ['gym'],
  'Points and rewards': ['member', 'gym'],
  'Badges and streaks': ['member'],
  'Challenges and quests': ['member'],

  'Invite a friend': ['member', 'gym'],
  'Win-back messages': ['gym', 'member'],
  'Dashboard and reports': ['gym'],
  'Notifications in one place': ['gym'],
  'Announcements': ['gym', 'member'],
  'A gym chat': ['member', 'coach', 'gym'],
  'Reels': ['gym', 'member'],
  'Staff permissions': ['gym'],
  'Activity log': ['gym'],
  'Your brand': ['gym', 'member'],
  'Switch off what you don’t run': ['gym', 'member'],
  'Joining rules': ['gym', 'member'],
  'Equipment register': ['gym', 'member'],
  'Every gym walled off': ['built'],
  'Support only when you say': ['gym'],
  'A data processing agreement': ['built'],
  'Versioned terms': ['member', 'gym'],
  'Their data, theirs to take': ['member'],
  'Answers with sources': ['member', 'gym'],
  'Documents read for you': ['gym'],
};
