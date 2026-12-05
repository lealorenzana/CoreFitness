# Manuscript vs the live system — what to change (checked 2026-11-17)

**Manuscript checked:** `Downloads\CORE Fitness_ A Cross-Platform … Occidental Mindoro.docx` (all 1,040 blocks read).
**System checked against:** what is pushed and in production — commit `062e8c2b`, deployed 2026-11-15
(admin, member/coach app and website all Ready), migrations 0001–0260 live, 17 Edge Functions deployed.
**Left out on purpose:** the new session's uncommitted work (vercel.json, push-sw, send-push, osm-gyms,
reel-preview edits) and everything not built yet (announcements phase 5, phase 6, billing gym owners, meal plans,
super-admin discounts, the 8 new tasks).

"para." numbers count the manuscript's paragraphs from the title page (Word does not show them). To find a spot, press Ctrl+F in Word and search for the quoted words in the "Manuscript says" column.

---

## A. Statements that are now WRONG (fix these first — a panelist can disprove them in the demo)

| # | Where | Manuscript says | System now | Change to |
|---|---|---|---|---|
| A1 | Scope para. 113; Def. *Payment Management* para. 128; Methodology para. 313, para. 315, para. 338; Unit test para. 380; Fig 143 text para. 731; Limitations para. 720 | "does not provide online payment gateway integration such as GCash, Maya …"; "payments are recorded by authorized personnel" only | **PayMongo QR Ph is live** (since 2026-11-02): a gym pays its Core Fitness plan online (pay before approval, 0224), and a gym can connect its own PayMongo account so members pay renewals/coaching online (0192, functions `paymongo-checkout`, `-connect`, `-webhook`). Cash recording at the desk still exists. Your own Fig 138 already says "in-app payments (QRPh, GCash, Maya)" — the manuscript contradicts itself. | "Payments are recorded at the desk (cash) **and** can be paid online through PayMongo QR Ph, which GCash, Maya and bank apps can scan. Online payment is a plan feature (Growth, Pro, and the trial)." Keep the limit honestly: **no real-money payment has been proven end-to-end yet** (staging marked it *not testable*). |
| A2 | Def. *Web Dashboard* para. 150; Methodology para. 304, para. 317, para. 325, para. 343, para. 346; Limitations para. 719 | Admin Dashboard "operates locally on the front-desk computer and is not publicly deployed" | The admin app **is deployed on Vercel** (corefitness-admin.vercel.app). The one app that is localhost-only is the **platform (Super Admin) app**. | Admin = deployed web app (Vercel). Add the platform app as localhost-only. |
| A3 | Everywhere: Intro para. 85, para. 303, para. 313, para. 315, para. 317, para. 318, para. 346, para. 441, Capabilities para. 707, Conclusion 1b para. 849, Maintainability para. 800 | "two independent applications" | **Four** apps on one Supabase backend: (1) Admin app — owner + front desk; (2) Member & Coach app — PWA, Android TWA; (3) Platform app — Core Fitness Super Admin (applications, billing, gyms, website words, What's new, usage); (4) Public website — marketing, pricing, gym list, apply form, application status, gym Terms/DPA/Privacy. Your Chapter IV already shows the website (Figs 9–23). | "Four applications …" and describe each once in Project Design, Coding and Project Description. |
| A4 | Def. para. 143 | "Trainer Rating and Evaluation System … not identified as an implemented feature" | Implemented (0042): a member rates a coach after a **completed** session; the member-facing average is withheld below 3 ratings; Fig 119 shows ratings. Your para. 406, para. 420 also say it exists. | Replace with a real definition. |
| A5 | Fig 13 para. 452 | "30-day free trial" | Gym trial is **7 days and then stops** (0198). | 7 days. Retake the screenshot. |
| A6 | Fig 18 para. 462 | plans "free trial, Starter, and Premium" | Platform plans: **Free trial (7 days)**, **Starter** ₱1,299/mo (₱12,990/yr, 75 members, 2 staff), **Growth** ₱2,999/mo (300 members, 6 staff), **Pro** ₱5,999/mo (unlimited). AI cap 300 / 1,500 / 4,000 questions a month. (Read from `platform_price_list()` today.) | Name all four; retake the screenshot. |
| A7 | Edge Functions: Def. para. 119, para. 332, para. 358 | "used for creating member, trainer, staff accounts and sending push" | **17 deployed**: create-member, create-trainer, create-staff, invite-account, approve-gym, send-push, send-email, ai-coach, paymongo-checkout, paymongo-connect, paymongo-webhook, erase-accounts, reset-gym-password, reset-login, sign-in-username, osm-gyms (gym map), reel-preview. (`fitness-assistant` exists in code, not deployed.) | List them by purpose (accounts, email/push, AI, payments, sign-in, maps, reels). |
| A8 | Methodology para. 304, para. 317, para. 339, para. 384; Rule-based unit test para. 735 | rule-based features "without using machine learning **or generative AI**" | True for the analytics — but the same paragraphs sit beside an LLM coach (Claude). Reads as a contradiction. | "The analytics are rule-based (no machine learning). The AI coach is the only generative-AI part and is separate." |
| A9 | Admin assistant para. 340, para. 385, Fig 79 para. 582 | assistant answers "using predefined rules" | The member **Assistant** answers from rules first; only questions the rules cannot answer go to a real Claude model (`ai-coach`), and only on plans that include it, with a monthly cap and member consent (Fig 98). | Describe the two layers. |
| A10 | Fig 111 para. 646 | coach page shows "remaining training sessions" | Coaching packages are sold **by the month** (`coachings.months`); there is no session count. | "package length and end date". |
| A11 | Fig 68 para. 560 / Fig 69 para. 562 / Fig 67 para. 558 | "find another coach", "switch coaches or end package" on the coach page | Since 14 Nov: on a package the member sees **one coach card**, *Book with <coach>* only (Find a coach is hidden), and package controls live in one **Manage package** sheet. | Retake these screenshots if taken before 14 Nov; reword. |
| A12 | Recommendation 4 para. 872 | "Consider adding an attendance kiosk" | The **kiosk already exists** (`/kiosk`, Fig 143 mentions it), plus Lobby TV. | Move to *Modification of the System* as done. |
| A13 | Recommendations 1 and 3 para. 869, para. 871 | customise colours; challenge end date; business permit at registration | **Done**: gym colours, 12 premium themes, light/dark, logo and photos (Your app); challenge "cannot end before it starts" (screen + database constraint); gym applications require **six documents incl. Mayor's/business permit** (0223), checked by the platform, with renewal reminders. | Move to *Modification of the System* as done. |
| A14 | Limitations para. 717 | "cannot fully operate as an offline system" | Still true overall, but there **is** offline support: saved reads with a banner, logged sets and chat queued until signal returns, and a check-in scanned offline is recorded when the connection comes back (0211). | Keep the limitation, add the offline support. |

## B. Deployed features the manuscript never mentions (add to Scope, Objectives' wording, Project Design/Coding, Project Description, Capabilities, Conclusion 1)

Group them so it reads as a system, not a changelog:

1. **Multi-gym SaaS (platform)** — gyms apply on the website, upload six business documents, pay their plan (PayMongo) before approval; Super Admin approves, bills, suspends, hides a gym; plans by size; each gym's data isolated by RLS (your Table 8 already tests this). Members can belong to several gyms and switch.
2. **Accounts** — invitations that are a login (one-time password by email), usernames + printed login slips, Google sign-in, Log out (this device) vs *Log out on all devices*, delete my account, the platform suspends an account.
3. **Gym styles — every rule the owner's** (the owner's rule: *the system adjusts to the gym*): "How does your gym work?" (open gym, classes, PT by appointment, coaching packages) with a preview before Apply; **pick your coach** and who approves it (coach / desk / coach then desk); **time slots and a crowd limit** (reserve or required, desk *Let in anyway*, days ahead, slots per day, cancel cut-off, weekly grid from opening hours); **repeat bookings, no-shows and late cancels** (0260). All off until the owner switches them on.
4. **Coaching** — coaching packages by month, package rooms (chat + classwork), coach house rules, coach check-in codes (a coach is never counted as a member visit), the coach app (Today, Personal training, Schedule, Packages), coach milestones.
5. **Engagement** — CORE Points ledger, rewards, challenges, weekly quests, badges/achievements, seasons and boards, weekly streak, Invite a friend (points or a desk reward), big-moment animations. A gym can switch points off.
6. **Member services** — freeze/cancel request with a reason and a **pro-rata refund quote** (RA 7394), waiver + fixed PAR-Q (a "yes" refers, never blocks), renewal and plan-switch requests, This week schedule, progress photos, targets, goals, routines/programs, free workout library.
7. **Communication** — gym group chat, coach chat, notifications + web push with preferences, reels (short videos from Facebook/TikTok links or uploads), What's new notes.
8. **Front desk** — QR + kiosk + Lobby TV, walk-ins and walk-in packs, shop/point of sale, End of day cash count, Retention calls, Activity log.
9. **Look and language** — gym branding, themes, light/dark per account, English + Filipino, 14 animated set-up guides.
10. **Legal** — member Terms/Privacy and gym Terms/DPA/Privacy (RA 10173), versioned by date, acceptance recorded; refund tiers and fees read from each gym's settings.
11. **Operations** — weekly encrypted database backup (GitHub Actions), CI on every push.

## C. Technology lists to update (Objective 2 para. 100 is right; Coding para. 319–343, Fig 8, Conclusion 2 para. 856–864 are short)

Add: PWA + **Android TWA**, **Vercel** (admin, member app, website — Def. para. 147 says only the member app), **Web Push (VAPID)**, **Anthropic Claude API** (Claude Sonnet), **PayMongo**, email sending, Framer Motion, Lucide icons, Recharts (admin charts), pg_cron (optional sweeps), **GitHub Actions CI**, **Playwright** (screen checks) and **PGlite** (SQL test suites). Note: the public website is plain CSS, not Tailwind (Def. para. 141).

## D. Chapter IV testing — replace guesses with the real results

The staging report (`C:\Users\USER\Documents\CoreFitness-Staging-Tests\REPORT.md`, section 6 has a paragraph ready to adapt) gives:
- **Functional/security/end-to-end: 134 cases — 130 passed, 0 failed, 4 not testable** on staging (real PayMongo money, AI coach without a key, push to a real phone, PWA/real devices). Per-module table in section 3.
- **Load, 500 synthetic members, free tier**: check-in all stored, none duplicated, 25/25 repeats refused, comfortable to 100 at once (p95 0.98 s), slower but lossless at 500 (p95 4.7 s); payments 500 stored with 500 unique invoices; a 20-seat class held exactly 20 at every stage; reports are the weak point (few answered under heavy concurrency) — say so, it matches your 4.00 "handle expected users" score.
- Codebase hash check: 1,925 files, 0 changed during the run.

Then **rewrite** the hedging sentences that read like notes, not findings: para. 736 "Based on the testing scope described in the manuscript…", para. 761 "…the screenshot alone does not establish a specific maximum capacity…", para. 763 "According to the testing procedure described in the manuscript…", para. 765 "…should not be used as evidence…". State what was tested and the number.

Also mention the automated suites: 110 SQL rule/security suites + screen checks run on every push, and the red-team suite (attacks as visitor/member/coach/other gym).

## E. Chapter IV/V structure

- **Modification of the System** para. 835–839: future tense and three empty headings. Fill with what was actually changed after the evaluation (A12, A13, plus whatever the evaluators raised that was fixed). Only list changes made after your evaluation date (the G Fitness session script is dated 8 Nov).
- **Recommendation 2** para. 870: email exists now (invitations and platform messages are emailed), but **the 11-digit mobile check is NOT done** — the app still accepts any 7+ digit number. Either build it before the defense or keep it as a recommendation.
- **Recommendation 5** (more trainer programs): Programs exist; adding more is content — keep.
- New recommendations that are true: payments proven with real money; meal-plan support (still out of scope); session-counted packages (only if gyms ask).

## F. Figures and diagrams

- **Redraw**: Fig 1 (IPO), Fig 2/3 (DFD level 0/1), Fig 4 if it names two apps, Figs 5–8, use-case, EDA and the hierarchical diagrams — they must show **four apps**, **platform admin (Super Admin)** as an actor, and external services **PayMongo, Anthropic, email, web push**. The hierarchy chart names (client / staff / office admin / system admin) do not match the roles used everywhere else (member / staff / admin / trainer + platform admin) and the coach has no chart.
- **Fig 23 (51 gyms, "most tagged DEMO")**: the 50 demo gyms are still live today but you plan to remove them — retake after removal, or caption it as the load-test setup.
- **Retake** any phone screenshot from before 14 Nov (navigation, coach card, Manage package, chat), and the pricing/registration ones (A5, A6).
- Consider adding screenshots for the big missing features: platform app, gym styles, time slots / Book a time, repeat bookings, kiosk, Lobby TV, freeze/cancel with refund quote, waiver/PAR-Q.

## G. Housekeeping errors in the document itself

- **List of Tables** para. 75 is a copy of the List of Figures; the List of Figures has 9 entries for 160+ figures.
- **Figure numbers 138–151 are used twice** (website screens, then unit tests); **Table 17 is used twice**.
- Fig 56 caption is glued to its paragraph (para. 537); Fig 151 has no caption and a stray "help^" (para. 703).
- Title on the cover says "LLM-Powered AI Coach"; the file name still says "NLP-Based Administrative Support".
- Edge-function count, migration count (now 260) — if you quote numbers, quote today's.

## H. Leave as is (still true, or not deployed yet)

- "No nutritional planning or meal recommendations" — still true (meal plans are not built).
- "No wearables, biometrics, turnstiles" — still true.
- Members archived, not deleted; RLS; four per-gym roles — true.
- Announcements: the page exists (Fig 45); pinned/scheduled announcements are **not** deployed — do not claim them.

## I. Decisions for the group (check with the adviser)

1. **Which gyms are in scope.** Intro/Data Gathering name three (G-Fitness, Fitness Regency, Ferrer Fitness; 60 respondents); Scope para. 112 names two (G-Fitness, Ferrer). Make them agree. (Only G Fitness is a real gym in the system.)
2. **Objectives.** Adding online payments and the platform may change Objective 1's wording — check with your adviser whether objectives can change this late, or fold them into the existing items (e.g. under *Membership, Account, and Payment Management*).
3. **Recommendation 2's 11-digit phone check** — build it before the defense, or keep it as a recommendation.
