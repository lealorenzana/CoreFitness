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
| Advisor `function_search_path_mutable` (298) | open | Low risk (definer functions set `search_path = public`); to sweep with the second half |
| Advisor `authenticated_security_definer_function_executable` (861) | accepted | By design: every write is a definer function that checks the caller inside (CLAUDE.md, "anything the client can grant proves nothing"); the red team attacks them as visitor, member, coach and another gym |
| Auth leaked-password protection | owner | A switch in the Supabase dashboard: Authentication, Sign In / Providers, Email, "Prevent use of leaked passwords" |

## Second half (sections 10 to 20 and 34 to 44)

| Group | Status | Notes |
|---|---|---|
| Legal and privacy (10 to 20): Terms, Privacy, DPA, consent, minors, retention, erasure, export, cookies and tracking (none wanted) | open | |
| Function (34 onward): every route reached, every feature reachable, failures said | open | `audit-routes.py`, `audit-dead-code.py`, `audit-writes.py` exist |
| Maintainability | open | |
| UI/UX | open | |
| Accessibility | open | |
| Performance (the owner's 20 items) | open | |
| Evidence and report (43, 44) | open | This file grows into the report |
