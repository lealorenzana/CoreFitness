# CORE Fitness manuscript — fix list for the group

**Why:** the system has grown since the manuscript was written. Some sentences now say the opposite of what the system does, and a panelist could see that during the demo. This list compares the 11/12 manuscript with the live system (as of 15 November 2026).

**How to use it:** open the manuscript in Word, press **Ctrl+F**, and type the words in the **"Search for"** column. Fix what you find, then tick the box. Do the items in Part 1 first.

**Do not add yet:** pinned or scheduled announcements, drop-in classes, small-group coaching, members-only hours, monthly billing of gyms, meal plans, and discounts. They are still being built.

## Part 1 — Sentences that are now wrong (fix these first)

| # | Where | Search for | What is wrong | Write this instead |
|---|---|---|---|---|
| 1 | Chapter I (Scope, Definition of Terms), Chapter III (Methodology, Testing), Chapter IV (Unit Testing, Limitations) | **payment gateway** (it appears 9 times) | The manuscript says there is no online payment. There is: members and gyms can pay online through **PayMongo QR Ph**, which GCash, Maya and bank apps can scan. Your own Figure 138 already says "QRPh, GCash, Maya". | "Payments can be recorded at the front desk (cash) or paid online through PayMongo QR Ph, which can be scanned with GCash, Maya or a bank app." Add as a limitation: "Online payment has not yet been tested with real money." |
| 2 | Chapter I (Definition: Web Dashboard), Chapter III, Chapter IV (Limitations) | **not publicly deployed** · **operates locally** · **operate locally** · **local front-desk** | The Admin Dashboard is **online** (hosted on Vercel), not only on the front-desk computer. | "The Admin Dashboard is a web application hosted online and opened in a browser at the front desk." |
| 3 | Throughout (Introduction, Chapter III, Chapter IV, Conclusions) | **two independent applications** · **two applications** · **two connected applications** | The system now has **four** parts, not two. | "The system has four applications that share one database: (1) the Admin Dashboard for the gym owner and front desk; (2) the Member and Trainer App; (3) the Super Admin app, used by Core Fitness to approve gyms, manage billing and the website; and (4) the public website, where gyms apply and members find their gym." |
| 4 | Chapter I, Definition of Terms | **This term is not included** | It says trainer ratings are not built. They **are**: members rate a coach after a finished session, and Figure 119 shows it. | Write a real definition: "Trainer Rating and Evaluation. The feature that lets members rate a trainer after a completed session. A trainer's average is shown to members only after at least three ratings." |
| 5 | Chapter IV, Figure 13 | **30-day free trial** | The gym free trial is **7 days**. | Change to 7 days and retake the screenshot. |
| 6 | Chapter IV, Figure 18 | **free trial, Starter, and Premium** | The plans are: **Free trial (7 days), Starter ₱1,299/month (up to 75 members), Growth ₱2,999/month (up to 300 members), Pro ₱5,999/month (no limit).** There is no "Premium" gym plan. | Use the four plan names and prices; retake the screenshot. |
| 7 | Chapter I and III, Edge Functions | **Edge Functions** (the definition and the Back-End list) | It says they only create accounts and send notifications. They now do much more. | "Supabase Edge Functions handle work that must happen on the server: creating and inviting accounts, sending email and push notifications, the AI coach, online payments (PayMongo), password and sign-in help, gym approval, the gym map and reel previews." |
| 8 | Chapter III (Project Design, System Design, Coding) | **or generative AI** | It says the system uses no generative AI, but the AI Coach **is** generative AI (Claude). It reads like a contradiction. | "The analytics are rule-based and do not use machine learning. The only generative-AI part is the AI Coach, which is separate." |
| 9 | Chapter III, Administrative Assistant | **using predefined rules and available system information** | Incomplete. The Assistant answers from rules first; questions the rules cannot answer go to the AI Coach (Claude), only for gyms whose plan includes it, with a monthly limit, and only if the member agrees. | Add that sentence after the existing one. |
| 10 | Chapter IV, Figure 111 | **remaining training sessions** | Coaching packages are sold **by the month**; there is no session count. | "…showing each member's package length and end date." |
| 11 | Chapter IV, Figures 67–69 | **find another coach** · **switch coaches** | Changed on 14 November: a member with a package sees one coach card and books only with that coach. Package options are under **Manage package**. | Retake these screenshots and update the descriptions. |
| 12 | Chapter V, Recommendation 4 | **attendance kiosk** | The kiosk **already exists** (Figure 143 even shows it). | Remove it from Recommendations; list it under "Modification of the System". |
| 13 | Chapter V, Recommendations 1 and 3 | **personalize colors** · **challenge end date** · **business permit number** | All three are **already done**: gyms choose their colours, themes and logo; a challenge cannot end before it starts; gyms must upload their business permit and other documents when they apply. | Remove from Recommendations; list under "Modification of the System". |
| 14 | Chapter IV, System Limitations | **cannot fully operate as an offline system** | Partly outdated. Some things work offline: saved screens can still be viewed, and check-ins, workout sets and chat messages made without signal are sent when the connection returns. | Keep the limitation, but add: "Some features work offline and sync when the connection returns." |
| 15 | Chapter I, Definition: Vercel | **used to deploy the Member and Trainer Application** | Vercel hosts the Admin Dashboard and the website too. | "…used to host the Member and Trainer App, the Admin Dashboard and the website." |

## Part 2 — Features the system has that the manuscript never mentions

Add these to **Scope**, **Project Design**, **Project Description**, **System Capabilities** and **Conclusion no. 1**. You do not need a paragraph for each; group them like this:

1. **Many gyms on one system.** Gyms apply on the website, upload their business documents (including the business permit), and pay their plan before approval. Core Fitness (Super Admin) approves them. Each gym only sees its own data.
2. **Accounts.** Staff, coaches and members can be invited by email; usernames and printed login slips; Google sign-in; "Log out on all devices"; members can delete their own account.
3. **Each gym sets its own rules.** The owner chooses how the gym works (open gym, classes, personal training, coaching packages) and switches features on or off. Examples: **pick your coach** (and who approves it), **time slots with a crowd limit**, **repeat bookings**, and rules for **no-shows and late cancellations**.
4. **Coaching.** Monthly coaching packages, a private chat room per package, coach check-in, and a separate coach app view.
5. **Rewards and motivation.** CORE Points, rewards, challenges, weekly quests, badges, seasons and leaderboards, weekly streaks, Invite a friend. A gym can turn points off.
6. **Member requests.** Freeze or cancel a membership with a reason, and see the refund amount first (computed fairly, following RA 7394); a waiver and health questionnaire (PAR-Q) before booking; renewal requests.
7. **Communication.** A group chat for the whole gym, coach chat, notifications and push alerts, reels (short videos), "What's new" notes.
8. **Front desk.** QR check-in, a self check-in kiosk, a Lobby TV screen, walk-ins, a shop (point of sale), and an end-of-day cash count.
9. **Look and language.** Each gym's colours, logo and themes; light and dark mode; English and Filipino; 14 animated how-to guides.
10. **Legal.** Terms of Service and Privacy Policy for members and for gyms, following the Data Privacy Act (RA 10173).
11. **Safety of data.** Automatic weekly encrypted backup of the database.

## Part 3 — Technology lists (Chapter III "Coding", Figure 8, Conclusion no. 2)

The lists are missing several tools that the system really uses. Add:

- **Progressive Web App (PWA)** and **Trusted Web Activity (TWA)**, so the app installs on Android
- **Vercel**, which hosts the apps and the website
- **Web Push**, for notifications
- **Anthropic Claude API**, for the AI Coach
- **PayMongo**, for online payments
- **Framer Motion** (animations), **Lucide** (icons), **Recharts** (charts)
- **GitHub Actions**, which tests the system automatically on every update
- **Playwright** and **PGlite**, the testing tools

Note: the public website uses plain CSS, not Tailwind.

## Part 4 — Chapter IV testing: use the real results

The system was tested on **13–14 November 2026** on a separate test copy of the database, with **500 test members**. Ask the system developer for the full report (REPORT.md); its section 6 has a ready-made paragraph.

- **134 test cases: 130 passed, 0 failed, 4 could not be tested** on the test copy (real-money payment, the AI Coach, push to a real phone, installing on real phones).
- **Check-in:** every check-in was saved, none twice, and all 25 repeat scans were refused. It handled 100 people at once easily (under 1 second); with 500 at once it was slower (about 5 seconds) but lost nothing.
- **Payments:** 500 payments saved, each with its own invoice number.
- **Classes:** a 20-seat class never took more than 20 people.
- **Weak point:** reports slowed down under heavy load. Say so honestly; it matches the evaluators' lowest score (4.00, "handles expected users").
- **The code did not change during testing:** 1,925 files were checked before and after.

Also **rewrite these four sentences**. They read like notes to yourselves, not findings:

- Search **Based on the testing scope described in the manuscript**
- Search **the screenshot alone does not establish**
- Search **According to the testing procedure described in the manuscript**
- Search **should not be used as evidence**

Replace each with what was tested and the result (use the numbers above).

## Part 5 — Chapter V and "Modification of the System"

- Search **Modification of the System**. It is written in the future tense ("will be") and has three headings with nothing under them. Write what was actually changed after the evaluation, in the past tense. That includes items 12 and 13 above.
- **Recommendation 2** (search **11-digit**): email is now sent for invitations and messages from Core Fitness. But the app **does not yet** check for an 11-digit mobile number, so keep that part as a recommendation unless it gets built.
- You may add these true recommendations: test online payment with real money; meal plans (not built yet); packages sold by number of sessions instead of by month.

## Part 6 — Figures and diagrams

- **Redraw the diagrams** (IPO, data flow diagrams, use case, the event-driven architecture diagram, the hierarchy charts). They show two apps; they must show **four**, plus the **Super Admin** and the outside services (**PayMongo, Claude AI, email, push notifications**).
- The hierarchy charts use the names "client / office admin / system admin". Everywhere else the roles are **member, staff, admin, trainer** (plus the **Super Admin**). Use one set of names, and add a chart for the trainer.
- **Figure 23** ("51 gyms", most marked DEMO): the 50 demo gyms will be removed. Retake it after they are removed, or explain in the caption that they were test gyms.
- **Retake** phone screenshots taken before 14 November, and Figures 13 and 18.
- Optional: add screenshots of features you now describe (Super Admin app, gym rules, time slots, kiosk, Lobby TV, freeze/cancel with refund, waiver).

## Part 7 — Errors in the document itself

- The **List of Tables** is a copy of the List of Figures, and the List of Figures has only 9 entries although there are over 160 figures.
- **Figures 138 to 151 are numbered twice** (the website screens, then the unit tests). **Table 17 also appears twice.** Renumber.
- Search **help^**: a stray word where Figure 151's caption should be.
- **Figure 56's caption** is joined to the end of its paragraph; put it on its own line.
- The **file name** still says "NLP-Based Administrative Support"; the title says "LLM-Powered AI Coach". Rename the file to match.

## Part 8 — Leave these as they are (still correct)

- No meal plans or nutrition advice.
- No wearables, fingerprint scanners or turnstiles.
- Members are archived, not deleted.
- Announcements page (Figure 45): correct as it is. Do not add pinned or scheduled announcements yet.

## Part 9 — For the group to decide (ask the adviser)

1. **Which gyms are in the study?** The Introduction names three (G-Fitness, Fitness Regency, Ferrer Fitness); the Scope names two (G-Fitness and Ferrer Fitness). Make them the same.
2. **Can the Objectives still change?** Online payment and the Super Admin app are not in the objectives. Either add them, or mention them under existing objectives (e.g., "Membership, Account, and Payment Management").
3. **The 11-digit mobile number check:** build it before the defense, or keep it as a recommendation.
