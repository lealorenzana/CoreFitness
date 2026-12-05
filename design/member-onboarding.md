# Member onboarding

2026-12-05. Owner requested a full redesign of `/onboarding`.

## Direction

Use the member app's gym colors, compact mobile controls and the Membership screen's clear hierarchy. The main flow fills the viewport rather than sitting inside a card. Keep the active action visible while only the question area scrolls. Larger screens add a textured charcoal side panel; no decorative circles. The photo stage uses the same charcoal gradient and fine grain.

Six steps: goals, experience, weekly rhythm, activities, optional photo, review. Goals and rhythm can be deferred. Experience and at least one activity are required to finish; setting up later remains available. Review rows return to their question and back to review. Existing answers load before editing is enabled.

Forward and backward navigation use short directional slide and fade transitions. Choices enter with a small stagger, selected checks have a brief scale animation, and the progress segments transition color. The footer stays still. Navigation locks during the transition to prevent accidental step jumps. Reduced motion removes these movements and delays.

The wide Endurance choice uses three explicit columns: icon, title and description, checkbox. It stays aligned at phone and desktop widths.

## Data and behavior

- Experience, interests and completion remain in `member_profiles`.
- Goals and rhythm use the signed-in account's `user_metadata.fitness_preferences`, read again on return. They do not book sessions, create a training plan or promise schedule-based recommendations. No migration is needed.
- A member without a profile row uses the existing account metadata parking keys, with explicit error checks.
- Writes are acknowledged online. Completion is the last preference write. A zero-row update is a failure. Account and active gym are rechecked before writing.
- A photo is cropped and staged locally, then uploaded on Finish. Undoing it or choosing Set up later causes no photo upload. If a photo saves before another request fails, the page says so and retries do not upload it again.
- Auth metadata, photo storage and profile writes cannot be one transaction with the current APIs. Failed saves keep the review open. The leave dialog explains possible partial saves.
- The completion screen uses the current gym role and membership status, not legacy profile status. Pending members see an approval explanation before returning to sign-in.

## Verification

The mocked Playwright fixture is `scripts/member-onboarding-check.js`. It intercepts Supabase calls and never uses a live gym. Covers all six steps at 320 × 640, 393 × 852 and 1440 × 900 in both modes, visible footer, saved-answer restoration, deferred photos, failures and retries, zero-row writes, account and gym changes, pending approval, skip, keyboard dialog behavior and reduced motion. Build and lint are run from `g-fitness-member`.
