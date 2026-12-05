# Member profile record

2026-12-05. Owner requested a complete personal and gym overview at `/member/profile`, with the professional document style of Waiver and no cards.

## Layout

A full-width record with a gym-colored top rule, member identity, a section index, numbered headings and plain definition-list rows. No rounded panels, filled identity card, pill statuses, shadows or decorative header artwork. Long emails and addresses wrap. Section links move focus to the relevant heading.

Seven sections: personal and emergency details; body measurements; training preferences; membership and payment; attendance and workouts; gym contacts and hours; account settings and documents.

## Data

`memberProfileService.ts` assembles the record. Identity is required; each other section reports its own read failure. Optional missing fields say not recorded. Activity counts use exact database counts, not the length of a truncated result. Recent body, workout, attendance and payment queries explicitly name the member and active gym.

Each body value has its own measurement date. Weight today requires a nonempty weight reading on the current local date. Future measurements are excluded. Older height and other sites remain visible when newer rows leave them blank. If the initial reading page is truncated, missing sites and a complete BMI pair are looked up separately. BMI never combines measurements from different dates and carries no medical classification.

Goals and weekly rhythm read the account preferences saved by onboarding. Experience, activities and training focus use the member record. Gym details and membership-specific hours are read from their existing sources. Standard hours are not presented as a guarantee that the gym is open now.

## Actions

Change or add email opens the existing password-checked confirmation flow. Link email opens connected sign-in settings, where a Google email can be linked to the same account. Change phone opens the existing profile editor and focuses the phone field. The editor now refuses to load editable defaults when extended personal details fail to read, preventing a later save from clearing them.

Body logging, histories, membership management, waiver, data export and account settings remain their existing functional routes. Profile itself does not mutate records. No stale identity cache is rendered after an edit.

## Verification

`scripts/member-profile-record-check.js` uses intercepted mock data only. The Playwright page uses Asia/Manila and a fixed 2026-12-05 00:30 local clock to verify the midnight date boundary. Includes 320, 393 and 1280 pixel layouts in both modes, full contact text, dated measurements, independent failures, empty records, email links, phone editing and refresh, and long reading histories. Build and targeted lint run from the member app.
