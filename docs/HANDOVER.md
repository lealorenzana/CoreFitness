# Handover: the work queue

Every AI working on this repo (Claude, Codex, any other) reads this file first, after `CLAUDE.md`.

**Rules for this list**
- When you finish a task, tick its box (`- [x]`), add the date and the commit id after it, and commit that change
  in the same commit as the work.
- Never tick a task that was not verified (a check run, a build, or the live system looked at). Say what was checked.
- Add a new task here when the owner gives one; remove nothing (a dropped task is ticked with "dropped by the owner").
- One AI at a time: two sessions editing this file at once will clash.
- Commit locally; push and deploy only when the owner says so.

## State on 2026-12-01

- Every planned feature has shipped. Migrations 0001 to 0305 are live (checked against the live database).
- `main` = a9a80ec3, pushed and deployed on 2026-12-01: website, admin and member apps on Vercel, with the new logo.
  The platform app is localhost only, by design.
- The system audit is complete: [AUDIT.md](AUDIT.md) has every verdict and its evidence.
- The owner's separate **design session** owns every design decision. Any other session never changes layout,
  styling or what a screen shows; it only adapts the fixture checks to the screens the design session ships.

## For the next session (wording and tests only, no design)

- [ ] **Translate every missing Filipino string.** 242 `t('…')` strings have no entry in
  `g-fitness-member/src/lib/i18n.ts`: gym chat 136, reels 56, about 50 on Today, Train, Coach, meal plans and
  Settings. Use the existing Taglish style ("Coach mo", "Sessions mo"). The gym chat files are byte-identical in admin
  and member: diff them first and keep them identical. The "Account" tab staying English is accepted. Then update
  `language-check` and `member-filipino-check` to the current screens.
- [ ] **Remove the em dashes from the app wording.** About 570 lines in member and admin, 3 in platform. Rewrite each
  sentence without "—"; number ranges keep the en dash; code comments may keep them; a lone "—" meaning "no value"
  may stay (ask if unsure). Not the legal pages (Terms, Privacy, the site's legal text): a word there needs a new
  version date and is a final task below. Wording only, never layout or styling.
- [ ] **Diagnose and repair the member fixture checks still failing:** trainer-scenarios, member-logins,
  member-navigation, member-reels, member-back-stack, member-chat-screen, member-repeats-noshows, and the
  action-colour line of member-switches.
- [ ] **Run and repair the platform (12) and website (7) fixture checks.**
- [ ] **First, re-run every check against the owner's redesign**, and adapt checks to the new screens, never the other
  way round.
- [ ] **After the design session ships the items below**, align member-train-check, member-today-check,
  member-lively (its Today points line) and member-coach-check to what it built. Until then leave them failing.
- [ ] *On hold:* database indexes, only where a measured slow query shows the need.

## For the owner's design session

- [ ] **The This week page** (`/member/week`, the gym's hours and closed days) has had no link from Today since the
  calm UI (9bac9e62). The owner decides: link it again, or retire it.
- [ ] **Today's "visits this month / days this week" strip and the points chip** were removed by the calm UI. The owner
  decides whether they come back.
- [ ] **Show the Assistant's subtitle again** (the owner said it should show). `g-fitness-member/src/pages/assistant.css`
  line 16 (`.member-assistant .member-title-row p { display: none; }`) hides the line in `ChatbotPage.tsx` that tells
  a member whether the app's built-in answers or the AI is answering.

## Owner decisions still open (from the audit)

- [ ] Name the TikTok, Instagram and Facebook reel players and the OpenStreetMap map tiles in the member Privacy
  (a Privacy change: new version date).
- [ ] Which email provider is actually set, Brevo or Resend, so the gym DPA names the right one.
- [ ] The under 18 rule: change Privacy §8's wording to match the app, or make minors desk only.
- [ ] Retention period, a breach procedure, business details and a data protection officer (wait for registration;
  never invent them).
- [ ] Confirm where the photos not made in house came from.
- [ ] The platform app's `npm run lint`: install ESLint, or remove the script.
- [ ] Member Terms §5 says nothing about cancelling a coaching package (0308: unpaid cancels at once; paid is
  reviewed, refund pro-rata for unused days, the gym decides). A Terms change needs a new version date.

## The owner's own steps

- [ ] Paste `0308_package_rules_and_cancellations.sql` (package approval fix, package cancel and refunds, the
  single sessions setting) before the next deploy of the member or admin app: both call its functions.
- [ ] Then paste `0309_events_slots_groups_fixes.sql` (events capacity and notices, slots, small groups, AI log date).
- [ ] Turn on leaked-password protection (Supabase: Authentication, Sign In / Providers, Email).
- [ ] Publish the 2026-11-29 gym Terms (platform: Settings, Gym documents).
- [ ] Remove the 50 demo gyms (platform button).
- [ ] The live PayMongo test payment (it must show Paid on Money; otherwise read the `paymongo-webhook` logs).

## Android app icon: rebuild the APK with the new logo (owner asked, 2026-12-01)

The Android app is a TWA: a shell that opens `https://corefitness-gym.vercel.app`, so every deploy already updates
what is inside it (the new logo shows on sign-in, loading and Get the app). Only the home screen icon and the
launch splash are built into the APK file itself, so they stay old until the APK is rebuilt. The live manifest
already serves the new icons (`pwa-192x192.png`, `pwa-512x512.png`, `maskable-icon-512x512.png`).

- [ ] **Walk the owner through the PWABuilder rebuild** (a browser job on pwabuilder.com: no Java on this computer,
  so an AI guides and checks, the owner clicks):
  1. pwabuilder.com → enter `https://corefitness-gym.vercel.app` → Package for stores → Android → Options.
  2. **Package ID must stay `app.vercel.corefitness_gym.twa`.** App name `Core Fitness`.
  3. **Raise App version and App version code** above the August 2026 build (e.g. version code 2, version 1.0.1);
     Android refuses to install over the old app otherwise, with only "App not installed".
  4. Signing key: **Use mine**, upload `signing.keystore` from `main\Core Fitness - Google Play package\`, key
     alias `corefitness`; the passwords are in `signing-key-info.txt` in that folder (never paste them into a chat,
     a repo file or memory). **Never let PWABuilder create a new key**: a new key makes it a different app and every
     phone would have to uninstall first.
  5. Download the zip. **Before installing anything**, open its `assetlinks.json`: the SHA-256 must be
     `51:A4:C8:DB:D3:D4:B9:7E:B3:1E:29:4E:68:5F:81:82:E9:63:B3:8C:B1:2A:9C:78:31:6E:E1:66:9D:FD:7D:26`.
     Different = wrong key, do not distribute.
  6. Install the new `.apk` over the old one on a test phone: it must update in place (stay signed in) and show the
     new icon. Then replace the APK the Get the app page offers (`g-fitness-member/public/core-fitness.apk`) and keep
     the new zip beside the old one in `Core Fitness - Google Play package\` (do not delete the keystore).
  7. iPhone has no APK: members re-add it from Safari (Share → Add to Home Screen) to get the new icon.

## Final tasks (only when the owner says "last tasks")

- [ ] Replace `docs/COREFITNESS.docx` with the 11/12 manuscript.
- [ ] Delete the paused staging project `core-fitness-staging` after the defense (irreversible: confirm first).
- [ ] Remove the em dashes from the member Terms refund table, with a new date in `lib/legalVersions.ts`.

## Traps that cost time (read before running checks)

- Playwright, axe-core and pglite live in `C:\Users\USER\sqlrun`; run `node <repo>/scripts/ci/run-ui-checks.mjs <name>`
  from there. Its name filter is a substring (`account-check` also runs `site-account-check`).
- Dev servers: admin :5174, member :5173. A server started by an AI session can stop when its turn ends; run long
  batches in short foreground slices. Restart a dev server after any `npm install` or `uninstall`.
- Before changing a failing check, confirm the feature still exists (renamed, folded, behind a menu, moved to another
  tab). This found real bugs: a payment confirmation that vanished, unreadable buttons in light mode, a stale label.
- To prove a failure is not yours, compare the failing lines with your change and without it.
- Writing backslashes through a shell heredoc into Python into a file turned `\b` and `\n` into control characters.
  Grep for `\x08` before committing.
- Playwright defaults to light mode: judge colours against the ground of the mode actually showing.
- Folded `<details>` and hover-only buttons are invisible to checks: open or hover first, as a person would.
