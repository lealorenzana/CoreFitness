# Demo data

**For a filled gym to test with, use [`scripts/fresh-start/`](../fresh-start/README.md)** —
it builds Core Fitness Lab (Gym #1) with four sign-ins on today's schema.

What is left here:

| File | What it is |
|---|---|
| `remove-demo-data.sql` | Calls `remove_demo_data()` (0117/0168): removes every row with a demo id (`5eed…`). The platform app's Platform screen does the same with a typed confirmation. |
| `part3/` | One member's two-year history, written for G Fitness and lealorenzanaa@gmail.com — both gone since the 2026-10-18 fresh start, so pasting it adds nothing. Kept because `scripts/sql/demo-part3.mjs` tests it and `scripts/fresh-start/3–5` are generated from it. |

The original seeds (parts 1 and 2) no longer load on today's schema. Part 1 lives on as a
test fixture in `scripts/sql/fixtures/` (never paste it); part 2 was removed on 2026-10-18.

**`lab-switch-members.sql`** (Part G, 2026-11-01) — paste once after migration 0229. Makes *Core Fitness Lab 2* (hidden, never billed, code LABTWO) owned by the Lab's owner login, and moves two of the Lab's made-up members through a real gym switch (one done, one waiting at the desk), so switching can be tried. Remove demo data takes the made-up members away; Lab 2 stays until deleted.

**`lab-populate.sql`** (2026-11-24) fills Core Fitness Lab's empty and stale pages (current terms and receipts, two weeks of check-ins and shop sales, End of day closeouts, coaching requests and the week ahead, class bookings and a waitlist, coach check-ins, equipment reports, notes, goals, freeze/cancel requests, referrals, testimonials, coach credentials, coaching prices, time slots). Ids `5eed9…`; re-runnable; dates follow the day it runs. **`lab-populate-remove.sql`** takes it all out (Remove demo data misses the gym-level rows).

**`lab-defense.sql`** (2026-11-24, defense day) fills what `lab-populate.sql` left at zero: 6 members waiting for approval, gym switches both ways with Lab 2, streak restores, cash taken out of the drawer, personal records from logged sets, weekly repeat bookings, a published waiver (with PAR-Q answers, a few flagged) and house rules signed by members and the demo logins, an AI top-up and its credits, and the next morning's check-ins, coach check-ins and payments. Ids `5eed8…`; new people `5eed0001-…-0000000000{41..48}` with seed emails, so Remove demo data takes them.

**`lab-today.sql`** (2026-11-25) fills the owner's queues for the day it runs: 3 session asks the coach already approved (the Lab is coach-then-desk), 2 gym-priced packages paid by GCash plus 1 awaiting payment, 3 open renewal requests (GCash, Maya, at the desk) and 5 counter sales earlier today. Ids `5eed7…`; re-runnable; remove with a delete on those ids (listed in the file).

**`lab-full/`** (2026-12-07) fills Core Fitness Lab so every feature shows data, starting from the Lab after Remove demo data (the four sign-ins and the plans). Run the files in the order `lab-full/chain.mjs` lists: `lab-full/1-people.sql` (40 made-up members, 3 coaches, two months of check-ins, payments, classes, bookings, 1-on-1, events, challenges, rewards, programs, equipment, walk-ins; taken from `fresh-start/2-test-gym.sql` without touching the sign-ins), `fresh-start/3–5`, `lab-populate.sql`, `lab-switch-members.sql`, `lab-defense.sql`, `lab-today.sql`, then `lab-full/2-everything-else.sql` (chat with a poll and a report, announcements, groups and members-only hours, meal plans, a stand-in, a package freeze and cancel to decide, small groups (switched on), coach dues and pay, transfers, freezes and refunds, day passes, booking pauses, app shop orders, the assistant and AI coach, share settings, referral codes, terms, signatures, win-back sends, invitations, staff permissions, routine history). `scripts/sql/lab-full.mjs` runs the whole chain on a copy and fails if any Lab table is left empty that `ALLOWED_EMPTY` does not name, if a second run adds rows, or if a sign-in changes. Ran on live 2026-12-07. Remove: the platform's Remove demo data (needs 0315 pasted: the seeded shop sales); gym-level rows keep ids `5eed6…` and `5eed0050…`/`5eed0051…`.
