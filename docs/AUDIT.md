# System audit (the owner's 44 sections)

The owner's full prompt (2026-11-15) split the audit in two. This file is the matrix: what was checked, how, the
verdict and the evidence. It never says "fully secure" or "legally compliant": it says what was checked and what was
not. Philippines only (RA 10173 Data Privacy Act, RA 7394 Consumer Act); the business is not registered yet, so no
legal name, address or tax number is invented anywhere (marked as waiting).

Status words: **done** (checked, fixed where needed, evidence named), **accepted** (checked, left as is on purpose,
reason given), **open** (not checked yet), **owner** (needs the owner's hand).

## First half: security (sections 1 to 9 and 21 to 33)

| Area | Status | Evidence |
|---|---|---|
| Secrets, access, RLS, payments, paid access, rate limits, email, tokens, uploads, SSRF, AI, injection, XSS, CSRF, API surface, races, dependencies, deployment, logs | done (2026-11-28) | commit c8f8b264 (headers, push loophole, toasts as text, OSM limits, reel cover redirects, router 7.18.5); the red team `scripts/sql/security-red-team.mjs` in CI |

### The leftovers, done 2026-11-29 (migration 0304, harness `scripts/sql/audit-security.mjs`)

| Finding | Status | What changed |
|---|---|---|
| `account_lockout_reason(email)` told anyone signed out whether an email was a suspended account, and why | done | Answers only the signed-in person about their own account; the member app asks before signing out |
| `is_email_taken` / `is_phone_taken` let anyone test emails and phones | done | The desk is unlimited; everyone else 20 answers an hour per address (IP), 300 in all, then "not taken" (the screens fail open, sign up decides) |
| `member_training_stats(uid)` answered any signed-in caller about any member of their gym | done | Callers lost EXECUTE; only the database's own functions use it |
| `gym_settings_select_authenticated` "any signed-in user reads every gym's settings" | done | Not a live leak: the restrictive `tenant_select` already limited reads to the caller's gym (checked live). The policy now says the gym itself |
| Trigger and event-trigger functions executable by anon / authenticated (advisor) | done | EXECUTE revoked (checked at CREATE TRIGGER, never when firing); clears most of the advisor's anon list |
| Advisor `security_definer_view` (7 views: trainer_busy_slots, class_availability, public_trainers, public_trainer_credentials, trainer_rating_summary, trainer_evaluation_summary, trainer_ratings_anon) | accepted | Each filters to the caller's own gym (`current_gym_id()`), is granted to authenticated only (no anon), and exists to show some columns of a table whose RLS cannot filter columns (DATA_ACCESS: "RLS filters rows, never columns"). Switching them to invoker would either leak the hidden columns or break the screens |
| Advisor `extension_in_public` (pg_net) | accepted | Supabase installs pg_net there; moving it would break the push trigger; nothing in it is reachable by a caller |
| Advisor `function_search_path_mutable` (298) | accepted (2026-11-30) | Checked live: all 299 such functions in `public` are SECURITY INVOKER (0 definer), so they run with the caller's own rights and a planted object could gain nothing the caller lacks; every definer function sets `search_path`. Pinning 299 functions in one migration would risk breaking ones that reach the `extensions` schema for no security gain |
| Advisor `authenticated_security_definer_function_executable` (861) | accepted | By design: every write is a definer function that checks the caller inside (CLAUDE.md, "anything the client can grant proves nothing"); the red team attacks them as visitor, member, coach and another gym |
| Auth leaked-password protection | owner | A switch in the Supabase dashboard: Authentication, Sign In / Providers, Email, "Prevent use of leaked passwords" |

## Second half (sections 10 to 20 and 34 to 44), checked 2026-11-30

Checked against the code, the live database (read only, through the connector), the owner's reference checklists
(`SCREENSHOTS FOR MASTER PROMPT CLAUDE`, 08 to 16) and the live apps (Lighthouse and a performance trace on the
admin and member sign-in pages). Not checked: every signed-in screen by hand, a lawyer's reading of the documents.

### Legal and privacy (10 to 20)

| Item | Status | Evidence |
|---|---|---|
| Privacy policy, Terms, refund policy exist and describe this system | done | Member `Terms.tsx` / `Privacy.tsx` (versions in `lib/legalVersions.ts`, both 2026-11-29); gym Terms, DPA and platform Privacy in `corefitness-site/src/legalText.ts`, edited and published from the platform (0262). Refunds are 0073's `max(pro rata, the gym's tier) minus a documented fee` (RA 7394), read from each gym's `refund_rules` |
| Consent recorded with the version agreed to | done | Register and Google sign-up send `TERMS_VERSION` / `PRIVACY_VERSION` (`Register.tsx:326`, `lib/api/google.ts:43`); later agreement through `accept_member_terms()`; gyms through `accept_gym_terms()` |
| No ads, no analytics, no tracking scripts | done | No tracker in any app (search for gtag, GTM, pixel, Vercel Analytics, PostHog, Hotjar, Clarity, Sentry and others: the only hits were the words "plausible" and "sEntry" in code). `index.html` of all four apps loads no third-party script |
| Cookie policy and banner | accepted | The site sets no cookies and uses no storage; the apps keep only the sign-in session and the offline copy in the browser's storage, which the service needs to work, so no consent banner is required for them. Privacy §4 and the site's §3 say so |
| Google Fonts | done (2026-11-30) | The owner said yes. Inter, Archivo Black and Plus Jakarta Sans are served with each app (Fontsource, Latin only, same family names, about 25 kB a weight), commit 26ac5aff. Checked in the browser: admin and member sign-in render in Inter and Archivo Black with 0 requests to Google; no built app contains `fonts.googleapis` |
| Reels from TikTok, Instagram and Facebook | owner | `lib/reelEmbed.ts`: YouTube uses `youtube-nocookie.com`, but a TikTok, Instagram or Facebook reel loads that company's player, which runs its own scripts and cookies while it plays (only the reel on screen mounts, `ReelPlayer.tsx`). Member Privacy §5 says "no third-party tracking scripts". Either the Privacy names these players (a word change, new date) or gyms are limited to YouTube reels. Owner decides |
| Map tiles | owner | The gym map (`GymMap.tsx`) and the location picker load tiles from OpenStreetMap, which sees the viewer's address on the internet. Not named in the member Privacy; add with the next Privacy change |
| Email provider named | owner | `send-email` uses Brevo when its key is set, else Resend; the gym DPA's list of services names only Resend. Owner confirms which secret is set; the DPA names that one (gym document change, published from the platform) |
| Under 18 | owner | The app asks a minor for a parent's or guardian's name (`Register.tsx:270`) and the gym's minimum age is enforced in SQL (0179 `join_decision`); live, 0 members under 18 without a guardian name. But member Privacy §8 says a minor is signed up and agrees **at the desk**, while the app lets them sign up themselves naming a guardian, and the guardian name is required only by the form, not the database. Owner picks: change §8 to match (word change), or make under 18 desk only (a candidate gym setting) |
| Collect only what is needed | done | Address and gender are optional at sign-up (`Register.tsx:323`); birth date is needed for the minimum age; health answers are desk only (RLS, Privacy §2) |
| Right to see and to download | done | Settings, Your data: `exportMemberData` / `downloadMyData` (`Settings.tsx:321`, `:565`) |
| Right to delete | done | 0225: locked at once, erased after 7 days; live `cron.job` `erase-due-accounts` runs daily (18:15 UTC), plus the Edge Function and app loads. Accounting rows stay as "Deleted member" and Privacy §6 says so. Small wording: §6's list still says "targets" (removed by 0274); fix with the next Privacy change |
| Retention period | owner | Privacy §7 keeps records "as long as the gym needs its own financial and attendance records": no number of years. Needs the business's registration and tax advice; not invented here |
| Breach handling | owner | The gym DPA §7 promises to tell owners without undue delay so they can meet the 72 hour NPC notice. There is no written internal procedure in `docs/`; worth writing before G Fitness onboards |
| Business details, data protection officer | owner | Waiting for registration: no legal name, address, tax number or DPO is invented anywhere; contact details come from `gym_settings` / `platform_public_terms()` |
| Unsubscribe link in emails | accepted | Every email is transactional (invitations, one-time passwords, the platform writing to a gym owner: `invite-account`, `platform-owner`, `EmailIt`); no marketing email exists. Notifications are switched off in Settings |
| Licences for fonts and images | owner | Inter is under the SIL Open Font License. Images (`public/mockup-art`, `admin-art`, site photos) are app captures or generated art per ROADMAP; the owner confirms the source of any photo not made in house |

### Function (34 onward)

| Item | Status | Evidence |
|---|---|---|
| Every route reached | done | `python scripts/audit-routes.py`: admin 0, member 0 routes with no link |
| Pages with no route | done | `audit-dead-code.py` lists 2 member files (`VisualDashboardTab`, `WorkoutProgressTab`); both are imported by `components/you/ProgressTab.tsx`, so false leads |
| Zero-row writes | accepted | `audit-writes.py`: 133 writes, 103 guarded, 30 not. Each of the 30 read: upserts (always write), own-row notification flags and deletes, push clean-ups that are meant to be idempotent, and `pending_registrations` clean-ups after the real action has gone through a guarded function (`rejectPendingRegistration` suspends through `setAccountStatus` first) |
| Failures said, rules in SQL | done | Covered by the CI suites (139 SQL suites green 2026-11-30 per the first half, `scripts/ci/ui-checks.json` for screens) |

### Maintainability

| Item | Status | Evidence |
|---|---|---|
| Type check | done | `tsc -b` exits 0 in all four apps |
| Lint | done, one left | Member clean. Admin had 1 error (`Date.now()` during render, `Dashboard.tsx:503`), fixed with a lazy `useState` initialiser. Platform: `npm run lint` fails because the app has no ESLint installed or configured; either add ESLint or drop the script (left for the owner's call; the site has no lint script by design) |
| Unused exports | accepted | `audit-dead-code.py`: 95 admin and 111 member exports nothing imports. Leads, not proof (it counts names); left in place, each to be checked before deleting |
| Unused dependencies | done | Never imported, removed: admin `@radix-ui/react-label`, `@radix-ui/react-separator`, `@radix-ui/react-slot`, `class-variance-authority`, `html5-qrcode`, `react-icons`, `sonner` (the app has its own `components/ui/sonner.tsx`), `tailwind-merge`; member `clsx`, `jsqr`, `tailwind-merge`, `zxing-wasm` (QR decoding lives in admin only). Both apps build afterwards |

### UI/UX

| Item | Status | Evidence |
|---|---|---|
| Screens follow the design system, light and dark, gym themes | done by reference | The CI fixture checks (`admin-light-check.js`, `member-light-check.js`, `member-theme-check`, `admin-ops-redesign-check.js`: no page scroll, no sideways table scroll) run on every push. No screen was redesigned in this audit: a separate session owns the look |
| Search engines | done | Admin sign-in failed Lighthouse's robots check (the app answered `/robots.txt` with its page). Added `g-fitness-admin/public/robots.txt` that asks crawlers to stay out: nobody needs the admin app in search results. The member app was left as is (its join links may be wanted in search; owner's call) |

### Accessibility

| Item | Status | Evidence |
|---|---|---|
| Lighthouse | done | Admin sign-in: accessibility 100, best practices 100. Member sign-in (phone): accessibility 96, best practices 100 |
| Touch target and two admin items | done (2026-11-30) | The owner said yes. Show password on member sign-in and both Register fields: 32 by 32 px tap area, icon in the same place (measured: 12 px from the field edge, centred). Settings' Your app link is underlined. The Schedule timetable (week and day) and the figures list (`FigBreakdown`, when its rows are not buttons) are keyboard stops with a name. axe now passes on every admin page and member screen |
| Images have text | done | Every `<img>` in the four apps has an `alt` (search on single-line tags) |
| Reduced motion | done | `prefers-reduced-motion` handled in the site and platform stylesheets; the member app's motion is CSS (`noc-*`) |
| Automatic checker on every page | done (2026-11-30) | axe-core (WCAG A and AA, serious and critical; contrast left to the sweep's own judge, which reads the glass surfaces) now runs on every page of `admin-light-check.js` and `member-light-check.js`; CI installs it next to Playwright. First run found 12; fixed without any visible change: names on the member progress bar (`ProgressBar` label), tab roles on Schedule's Week/Day/Month and Inbox's folders, labels on the refund percent and fee fields. Member: none left. Admin: 2 left that changed the look, done once the owner agreed (next row) |

### Performance (the owner's 20 items)

| Item | Status | Evidence |
|---|---|---|
| Cache API responses / expensive queries / server caching | done | Offline reads and per-member caches (`lib/offlineReads.ts`, `lib/memberCaches.ts`); hashed assets cached by Vercel (`vercel.json` Cache-Control). No server cache layer: Supabase answers directly, which the free tier load test (staging QA v2, 500 members) found sufficient |
| Load balancer, CDN, connection pooling | done | Provided by the hosts: Vercel's edge network serves the apps; Supabase's pooler (Supavisor) pools connections |
| Index the database | open | Advisor: 321 foreign keys without a covering index (info), 29 unused indexes. Index only what a slow query shows (adding 321 slows every write); `scripts/sql` has no timing data yet |
| N+1 queries | accepted | Screens are assembled in services and SQL functions (CLAUDE.md, data access layer); no loop of awaited queries was found in the services searched. Not proven for every screen |
| RLS cost | done, to paste (2026-11-30) | Migration 0305 wraps `auth.uid()` / `auth.jwt()` / `auth.role()` as `(select ...)` in 134 plain policies, in place with ALTER POLICY (commit 9d45bc80). Left alone on purpose: 24 policies with a subquery of their own and 17 on tables another policy's subquery reads; the wrapper is itself a subquery, and on `classes` it made Postgres's recursion check fail (tenancy-isolation caught it on the first version). Harness `scripts/sql/policies-read-user-once.mjs` (in CI); all 140 CI rule suites pass on top of it. The 372 `multiple_permissive_policies` are left: merging policies changes how they read |
| Compress images | done | `shrinkImage` on uploads (9 files). Lighthouse: admin sign-in serves about 355 kB more image than needed, member sign-in about 85 kB (the sign-in art) |
| Loading skeletons | done | `SkelRows` / skeletons in 92 files |
| Debounce inputs | done | Search fields debounce (4 files); no typing-triggered query fires per key that was found |
| Split code into chunks / lazy loading | done (2026-11-30) | Member: 184 chunks through `lib/lazyPage.ts`. Admin was one 3.2 MB script; now every page but the sign-in loads when first opened (commit 49982014; `lazyPage`, copied from member, reloads once onto a new build if a page file is gone after a deploy). Sign-in downloads 848 kB; the shell keeps its sidebar and shows `SkelRows` while a page arrives. All 89 admin fixture checks ran on it: 70 pass; the 19 that fail fail without the change too (compared line by line, and the sweep check again after warming the server) |
| Paginate large lists | done | `usePaged`, `Pager`, `useFitRows`, preview plus See all (39 files) |
| Lighthouse audit | done | See Accessibility; measured LCP 484 ms admin, 339 ms member, CLS 0 on both (desktop line, no throttling) |
| Compress API payloads, minify JS and CSS | done | Vercel and Supabase send compressed responses; Vite minifies builds |
| Unnecessary re-renders | accepted | `useMemo`/`memo` in 78 files; motion is CSS. Not profiled screen by screen |
| Defer non-critical scripts | done | No third-party script; the Google Fonts request is gone too (fonts served with the app) |
| Unused dependencies | done | See Maintainability |

### Evidence and report (43, 44)

**Checked:** the legal and privacy promises against the code and the live database, the three function audits, type
check and lint in all four apps, dependencies, the database's performance advisor, and the live sign-in pages of
admin and member (Lighthouse and a performance trace). **Fixed:** the admin lint error, 12 unused dependencies, the
admin `robots.txt`, fonts served with the apps instead of Google, admin route splitting, 0305 (to paste), axe in CI with
its invisible fixes; the advisor's mutable search path was checked and accepted with its reason. **Left for the owner:**
the reel players and map tiles in the member Privacy, the email provider in the DPA, the
under 18 wording or rule, the retention period, a breach procedure, business details, image sources, the Show
the platform's lint script, pasting 0305, and the Supabase leaked-password switch. **Still open:** indexes driven by measured slow queries; the member
fixture checks that CI already reported failing (`member-join-check`, `gym-picker-check` and others) need the same repair.
**Repaired 2026-11-30 (3f226422, ed39b353):** all 89 admin fixture checks pass; the repair found three real bugs (the Paid
confirmation vanishing after a PayMongo payment, the photo buttons unreadable in light, two Settings sections crashing
on a reply without lists) and one check (`refer-check`) that could never fail. This audit does not show the system is fully secure or legally compliant; it shows what was checked and how.
