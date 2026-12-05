import { EVERYTHING, TABS, visibleDestinations, type Destination } from '../components/layout/memberNav';
import type { GymApp } from '../lib/gymApp';
import { indexSearchEntry, type IndexedSearchEntry } from '../lib/globalSearch';

/** Existing routes only. More's widgets are not the boundary of app search. */
const PAGES: (Destination & { keywords: string })[] = [
  { label: 'More', path: '/member/more', keywords: 'all pages widgets global search find navigation menu' },
  {
    label: 'Profile',
    path: '/member/profile',
    keywords:
      'person people personal self profile own information weight today contact emergency gym details',
  },
  {
    label: 'Workout',
    path: '/member/book-class?tab=workout',
    keywords: 'train exercise training lift strength',
  },
  {
    label: 'Coach',
    path: '/member/book-class?tab=coach',
    module: 'coaching',
    keywords: 'trainer personal training pt instructor people',
  },
  {
    label: 'Classes',
    path: '/member/book-class?tab=classes',
    module: 'classes',
    keywords: 'book class group timetable schedule yoga boxing zumba',
  },
  {
    label: 'My sessions',
    path: '/member/sessions',
    keywords: 'booking bookings reservations approval cancelled session history',
  },
  {
    label: 'This week',
    path: '/member/week',
    keywords: 'calendar schedule timetable gym hours closed opening days',
  },
  {
    label: 'Training library',
    path: '/member/workouts',
    keywords: 'free workouts resources videos exercise instructions how to tutorial',
  },
  { label: 'Today’s workout', path: '/member/workouts/today', keywords: 'today exercise workout routine' },
  {
    label: 'Routines',
    path: '/member/track',
    keywords: 'saved workout exercises create routine leg day chest back',
  },
  {
    label: 'Log a workout',
    path: '/member/track/log',
    keywords: 'record add workout session reps sets kilograms weight lift',
  },
  {
    label: 'Training programs',
    path: '/member/programs',
    module: 'programs',
    keywords: 'programmes weeks plan gym workouts coach assigned',
  },
  {
    label: 'Body measurements',
    path: '/member/body',
    module: 'progress',
    keywords: 'weight today height bmi waist hips chest arms shoulders body fat measurements timbang sukat',
  },
  {
    label: 'Log a body reading',
    path: '/member/body?log=1',
    module: 'progress',
    keywords: 'add update weight today measure height body fat record',
  },
  {
    label: 'Body reading history',
    path: '/member/progress/readings',
    module: 'progress',
    keywords: 'previous measurements past weight readings',
  },
  {
    label: 'Progress photos',
    path: '/member/progress-photos',
    module: 'photos',
    keywords: 'pictures before after progress image photo',
  },
  {
    label: 'Workout history',
    path: '/member/workout-history',
    keywords: 'past sessions logged duration exercise history',
  },
  {
    label: 'Visit history',
    path: '/member/visits',
    keywords: 'attendance check in check-in gym visits barcode qr',
  },
  {
    label: 'Gym plan',
    path: '/member/gym-plan',
    keywords: 'weekly plan reminders training days routine schedule',
  },
  {
    label: 'Meal guide',
    path: '/member/meal-plan',
    module: 'assistant',
    keywords: 'food nutrition meal eating guide diet',
  },
  {
    label: 'Coach messages',
    path: '/member/messages',
    module: 'chat',
    keywords: 'private conversation dm inbox trainer message chat notes',
  },
  {
    label: 'Coaching spaces',
    path: '/member/rooms',
    module: 'rooms',
    keywords: 'room classwork assigned checkin homework coach feedback submissions',
  },
  {
    label: 'Coach notes',
    path: '/member/coach-notes',
    module: 'coaching',
    keywords: 'feedback trainer evaluation notes instructions',
  },
  {
    label: 'Gym updates',
    path: '/member/from-your-gym',
    keywords: 'announcements news updates notices posts',
  },
  {
    label: 'Gym events',
    path: '/member/events',
    module: 'events',
    keywords: 'event activities registration upcoming',
  },
  {
    label: 'Personal records',
    path: '/member/records',
    module: 'progress',
    keywords: 'pr best record lifts personal best',
  },
  {
    label: 'Record wall',
    path: '/member/records/all',
    module: 'progress',
    keywords: 'records leaderboard gym wall',
  },
  {
    label: 'Achievements',
    path: '/member/achievements',
    module: 'engagement',
    keywords: 'badges earned trophies milestones',
  },
  {
    label: 'Challenges',
    path: '/member/rewards?tab=challenges',
    module: 'engagement',
    keywords: 'challenge goals rewards participate',
  },
  {
    label: 'Completed challenges',
    path: '/member/challenges/completed',
    module: 'engagement',
    keywords: 'past completed challenge history',
  },
  {
    label: 'Reward requests',
    path: '/member/rewards/requests',
    module: 'engagement',
    keywords: 'redemption reward claim pending requests points',
  },
  {
    label: 'Payment history',
    path: '/member/payments',
    keywords: 'receipts invoice cash paid payment dues billing money balance',
  },
  {
    label: 'Renew membership',
    path: '/member/renew-membership',
    keywords: 'renewal subscription plan expired membership pay',
  },
  {
    label: 'Freeze or cancel membership',
    path: '/member/pause-or-cancel',
    keywords: 'pause stop cancel freeze suspension refund membership',
  },
  { label: 'Transfer membership', path: '/member/transfer', keywords: 'transfer membership another person' },
  {
    label: 'Gym waiver',
    path: '/member/waiver',
    keywords: 'waiver parq health questionnaire consent signature agreement sign',
  },
  {
    label: 'Edit profile',
    path: '/member/profile/edit',
    keywords: 'name photo birthday birth age gender address emergency contact personal details',
  },
  {
    label: 'Change phone number',
    path: '/member/profile/edit?field=phone',
    keywords: 'phone contact telephone cellphone mobile number change edit',
  },
  {
    label: 'Change email',
    path: '/member/change-email',
    keywords: 'email address inbox confirmation add link email palitan',
  },
  { label: 'Username', path: '/member/username', keywords: 'username login handle change account pangalan' },
  {
    label: 'Change password',
    path: '/member/change-password',
    keywords: 'password security change update reset account',
  },
  {
    label: 'Sign-in methods',
    path: '/member/settings?section=signin',
    keywords: 'google link email login sign in unlink connected account',
  },
  {
    label: 'Notification settings',
    path: '/member/settings?section=notifications',
    keywords: 'push notifications alerts sounds bookings payments events mute',
  },
  {
    label: 'Trainer sharing',
    path: '/member/settings?section=coaches',
    keywords: 'privacy share data trainer coach permissions access',
  },
  {
    label: 'Assistant access',
    path: '/member/settings?section=ai',
    module: 'assistant',
    keywords: 'ai consent assistant access training privacy',
  },
  {
    label: 'Language and look',
    path: '/member/settings?section=language',
    keywords: 'language filipino english tagalog dark light theme appearance phone mode',
  },
  {
    label: 'Your data',
    path: '/member/settings?section=data',
    keywords: 'download export data delete account privacy records copy',
  },
  {
    label: 'Account and app',
    path: '/member/settings?section=account',
    keywords: 'settings logout sign out all devices legal app about',
  },
  {
    label: 'Gym details',
    path: '/member/settings?section=gym',
    keywords: 'contact gym owner address phone email opening hours',
  },
  {
    label: 'Training preferences',
    path: '/onboarding',
    keywords: 'onboarding goals experience activities interests rhythm fitness preferences',
  },
  { label: 'Account activity', path: '/member/activity', keywords: 'activity history account changes audit' },
  {
    label: 'Invited friends',
    path: '/member/refer/invited',
    module: 'referrals',
    keywords: 'referral invited friends invitation history',
  },
  {
    label: 'Terms of use',
    path: '/terms',
    keywords: 'terms conditions membership rules payments refund agreement legal',
  },
  {
    label: 'Privacy policy',
    path: '/privacy',
    keywords: 'privacy personal data health photos records policy rights',
  },
];

export function searchPages(app: GymApp | null, translate: (value: string) => string): IndexedSearchEntry[] {
  const pages = new Map<string, IndexedSearchEntry>();
  const all = [
    ...TABS.map((tab) => ({ label: tab.label, path: tab.path, keywords: tab.eyebrow })),
    ...EVERYTHING.flatMap((g) =>
      g.items.map((item) => ({ ...item, keywords: `${g.group} ${item.blurb ?? ''}` })),
    ),
    ...PAGES,
  ];
  for (const item of all) {
    const visible = visibleDestinations([item], app)[0];
    if (!visible) continue;
    const previous = pages.get(item.path);
    pages.set(
      item.path,
      indexSearchEntry({
        id: `page:${item.path}`,
        group: 'Pages & shortcuts',
        title: translate(visible.label),
        subtitle: visible.blurb ? translate(visible.blurb) : 'Open this page',
        path: item.path,
        module: visible.module,
        direct: true,
        text: `${previous?.text ?? ''} ${item.keywords} ${item.label} ${visible.label} ${PAGE_ALIASES[item.path] ?? ''}`,
      }),
    );
  }
  return [...pages.values()];
}

const PAGE_ALIASES: Record<string, string> = {
  '/member/notifications': 'notifications unread alerts inbox messages updates coach feedback bell',
  '/member/equipment': 'equipment machines treadmill dumbbell weights broken repair use instructions',
  '/member/shop': 'shop products buy purchase stock orders supplements gear merchandise',
  '/member/rewards': 'rewards points redeem claim voucher gifts prize challenges',
  '/member/membership': 'membership account plan subscription qr barcode check in code renew expiry',
  '/member/slots': 'gym visit time slots capacity crowd reserve reservation booking occupancy',
  '/choose-gym': 'gyms switch gym join change location home gym',
  '/member/chatbot': 'assistant chatbot ai ask questions help training rules',
  '/member/help': 'help support how to guide instructions tours contact',
};
