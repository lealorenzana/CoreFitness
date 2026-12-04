# Design system

### Coaching payment QR and receipts

Payment notifications and checkout returns open the current package's payment sheet
through `?tab=coach&package=1`; preserve checkout markers and allow dismissal.
Show the recipient's real uploaded payment QR, with enlarge/save and wallet-app scanning
instructions. Never derive a payment QR from an account number. Trainers can add,
replace or remove a QR under Packages → Money without recreating their account.
Receipt screenshot and camera controls appear only when the receipt persistence RPC
is available. Images are resized, stored privately and fetched only after View receipt.
The member and actual recipient may view them; viewing never confirms payment.
Keep reference-only payment working before migration 0306 is installed.


### Floating Today notices and coaching navigation

Pinned announcement and event messages appear as compact frosted notifications below
Today's toolbar, portalled outside page flow. Use a short text preview, an opaque-enough
solid-color mix and blur; never show the attachment in the floating preview. View update
opens a centered detail dialog containing the full text and image, then the original
action link. Preserve owner-controlled Hide, scrolling persistence and the no-pin state.
There is no Gym updates launcher. Member hours, normal event entries and notification
setup stay in their original positions.

The Coach carousel always includes a dedicated package card and an All coaches card.
An existing package opens its management/details; without one, the package card
opens package coach selection. All coaches opens the current gym's directory and
individual full profiles. Preserve the glass composition, swipe and keyboard controls.

Standalone member coach chat uses a 66px toolbar, coach profile shortcut, a small
relationship caption, incoming/sent bubbles and a compact docked composer. Its styles
are scoped to member coach chat so trainer timelines retain their presentation.
Conversation row swipes track the pointer and always settle fully open or closed,
including repeated drags to an unchanged state; vertical scrolling never opens chat.

### Member page fit and Today navigation

Today keeps only the identity and action icons in its fixed header. Its local
date and live points balance belong to the scrolling content. The three root
pages (Today, Train and Account) end with 16px breathing room above the in-flow
navigation, without an additional 72px assistant clearance. Other pushed screens
retain their existing clearance. The From your gym dialog has one bounded flex
body, hidden scrollbars, a fixed header and enough inner bottom padding to reach
the final content on short phones.

Reserve a gym visit lives in More → Your gym, gated by the slots module. Today
only shows Your gym reservation when a non-expired reservation exists; no empty
booking prompt or spacer. Keep existing capacity, booking and cancellation rules.

### Your sessions

Use the compact 66px header with one Book action. An edge-to-edge summary meets the
header and reflects the selected status/type: actual session count, scheduled duration,
known coaches and date range. Past history must not lead with unrelated current-month
statistics. Scheduled time describes booking duration, never completed exercise time.
Keep compact Upcoming/Past/Cancelled count tabs and a separate quiet type filter.

History uses full-width cards grouped by month. Each card leads with its actual date/time
and the coach's name (or class title), then duration, payment/location and existing
attendance/cancellation information. Remove the narrow date gutter and repeated generic
PT titles. Keep calendar export, cancellation/withdrawal, repeats, evaluation, rebooking,
pagination and session deep links. Empty panels fill the remaining viewport without
extra dock clearance or duplicate booking buttons. Surfaces use readable gym-primary
gradients, including opaque light-mode treatments.

### Coaching tarot cards

The single-session picker and its booking/confirmation steps use gym-themed tarot
frames with engraved perimeter artwork. Keep ornament away from labels and controls.
Use primary/secondary gym tones, a centered coach portrait, real ratings, specialties
and real available-time previews. Unpublished ratings use the existing Not rated yet
state. Swiping moves the front card aside before it returns behind the next card;
never crossfade or allow competing gestures during this sequence. Respect reduced motion.

The time card centers the profile, preserves independently scrollable dates, and lists
real slots with disabled conflicts/plan gates. Put long clash reasons below the compact
time buttons. The bottom instruction uses a frosted strip and vignette. Swipe the card
or use About your coach to flip to the actual bio, focus areas and qualifications;
keep dates selected on return. The confirmation uses a matching ticket and readable
notes field while preserving the existing request/instant-confirmation behavior.

Package coach selection uses the same deck with more space, foil borders, a restrained
light sweep and glow on each reveal. These are visual treatments, not claimed rarity
or coach quality. Place Your focus above the deck; keep search/sort in an explicit
filter dialog. Selecting a card opens the dedicated package route. Term selection
uses the gym's actual lengths, prices and approval rules, with a compact header and
one request action. Do not invent a recommended term or imply a price for trainer-direct
packages. History is a paginated archive of original terms. The hub's Past packages
link sits below Upcoming sessions. The two training-choice cards use a minimal version
of the frame and keep their existing two-column layout and swipeable details.

### Coach training choices

The Coach tab uses `coach-glass.css`, scoped through `data-train-tab="coach"`.
Use a luminous full-width stage with floating Overview/Messages pills and a
swipeable image-led card deck. Blurred neighboring cards peek from both sides;
the centered card has a state badge, real details and a frosted action strip.
In dark mode the stage is a restrained, near-black tint of the gym's primary
color; light mode keeps an opaque pale stage. Omit the redundant “Your coaching”
label above Overview/Messages. The stage transitions into one dark section with a
rounded top, compact session/history/package links and an editorial image/text
session preview. Avoid replacing this composition with separate dark utility boxes.
With a package, cards show the coach, term/progress/payment details, and sessions.
Without one, feature the next single session or discovery. Tapping the package
opens its existing management/request controls in a glass sheet. Messages navigates
to the full-page `/member/messages` inbox; never use a floating conversation list
or repeat that section at the page bottom. The pill count is actual unread messages.
The inbox merges existing conversations, eligible coaches and the active package
without duplicate coach rows. Show avatars, previews, timestamps, unread badges,
search and All/Unread filters. Opening a row uses the full Messenger-style chat
even for package conversations, retaining their room context. Preserve old message
notification links. The inner search input has no glow/outline; its container gets
a subtle focus border, while other controls retain visible keyboard focus.
Messages uses the compact 66px pushed-page header. Conversation rows swipe left
to reveal Mark read and Mute/Unmute for existing conversations; read rows offer
View coach instead of Mark read. Contacts without a conversation offer View coach
and Message. A visible actions button provides keyboard access, and Escape closes
the rail. Swiping never opens chat or writes data. Use opaque row fronts so hidden
actions do not show through in light mode. Do not add unsupported delete/archive.
Use actual coach photos where available, and generic equipment photography as
the fallback, never a stock person's photo presented as the named coach. Existing
licensed planner photography supplies the generic imagery. Keep the shared header
size. The two choice cards use circular icons, aligned solid-color
actions and horizontally swipeable overview/details pages instead of expanding
approval/payment/term copy. The card height stays fixed while its body snaps
between pages; small page controls and keyboard arrows offer the same access.
The content viewport is 120px on standard phones and 138px on narrow phones;
keep its indicator and action spacing compact without changing height on swipe.
Sessions, conversations, package history and active-package controls share the
glass surface. Light mode has opaque pale surfaces; without backdrop-filter use
opaque raised surfaces. Dragging follows the finger; departing cards shrink and
blur behind incoming cards, with animated indicators, subtle photo/light drift
and press feedback. Reduced motion removes those effects while keeping swipe,
arrow and keyboard navigation functional. A swipe never activates the card.

Choose how to train uses two equal columns on phones as well as larger screens.
Cards stretch equally, their 1:1/Plan badges stay clear of wrapping titles, and
56px minimum-height action buttons align at the bottom. Keep the gym's own
availability, wording and destination routes. A single offered option spans both
columns. Scope to `.member-coach [data-training-choices]`.

Coach flow keeps single sessions and packages separate. One session opens
`/member/book-session`; package picking opens `/member/coaching-packages`, then
`/member/coaching-packages/:trainerId` for duration, cost and request submission.
Reuse the existing package approval/payment rules, never the slot-request action.
The package-coach directory has the compact 66px header, a three-step flow cue,
swipeable goal filters, search/sort and portrait-led coach passes with one package
options action. Use only actual coach photos or initials. Keep specialties,
experience and ratings grounded in directory data. Single-session directory
presentation and destinations remain unchanged.
An existing open package/request blocks another request; an unreadable package
status must not be treated as no package.

The hub summary reflects active package, pending package, next single session,
or choosing how to train. Active packages take priority over newer requests and
retain package management. Past packages are one compact count/link on Coach,
opening `/member/coaching-history`, with search and 20 records per page. Never
expand the full history inline. Its dates are labelled original term, not the
actual early-end date. Keep historical terms separate from shared conversations.
Session rows open their booking details. Show shared single-session conversations
once per coach, independently of session history; only a current active package
can redirect that coach's chat into its package room. Ended rooms cannot capture
single-session chat links.
Permanent coach changes require the desk; the existing stand-in action is temporary.

### Classes notebook (2026-12-03)

Only Train's active Classes tab uses notebook stationery. Keep the shell's tab
navigation and existing booking logic; use `data-train-tab="classes"` for scope.
The training-level picker opens in a centered, dismissible notebook dialog rather
than expanding inline. Changing a level retains the saved choice until a new one
is saved. Dismissing an unanswered picker leaves a Choose your training level entry.
The page has spiral binding, ruled paper, a margin rule, gym-primary ink and
highlighter marks, irregular calendar outlines, and taped class notes. Dark mode
uses charcoal paper and warm light ink; light mode uses opaque ivory paper and
dark ink. Booking confirmation adopts the same paper style only while this tab
is active. Workout, Coach and standalone booking retain their existing design.
The shared 20px title and standard header spacing stay consistent with Workout;
spiral binding starts the scrolling notebook below the tabs. Dark paper mixes
3% gym primary into near-black `#07080b`; raised notes use 4% over `#101216`.
Muted ink and ruling carry a subtle matching tint, without a fixed green cast.
Light paper stays opaque with a 1–2% gym tint and neutral dark ink.
The Events and announcements entry uses a filled primary-tinted paper button,
accent outline, calendar emblem and trailing arrow, with a minimum 58px height.
Keep this entry visible even when the upcoming events list is empty.

Kalam regular/bold are bundled locally as Latin WOFF2 subsets with the SIL OFL
license in `g-fitness-member/public/fonts/kalam/OFL.txt`; source:
https://github.com/google/fonts/tree/main/ofl/kalam. Keep body handwriting readable,
real date buttons at least 44px tall, visible focus, and existing reduced-motion
calendar behavior. The diary opens to a Monday–Sunday week with swipe/arrows;
Full month expands the existing calendar. Date numbers show class counts beneath
them; no visible horizontal scrollbar. My bookings links to the existing sessions
screen. Use taped session notes with explicit time range, coach, duration,
location, level, seats and one state-aware action. Confirmed/pending, waitlist,
drop-in, full and locked states use the existing booking decisions.

Motion is purposeful: week slides, month expansion, staggered note entrances,
one-time count-stamp arrival and looping SVG exercise stickers with ink sparks.
Reduced motion removes looping decoration and movement. Stationery and sticker
art use CSS/native SVG rather than raster animation or generated images.

### Member action buttons

Use solid gym-theme colors for Nocturne action buttons, including tinted surfaces for
quieter actions. Keep action buttons free of gradients and glow, including animated
glow. Today’s booking row and both check-in controls follow the same treatment.
Today reserves the full action fill for Renew when access has expired, the dock’s
Check in before a visit, or the visible workout action after check-in. Expiring-soon
renewal, the inline check-in shortcut, and booking use solid neutral surfaces.
Points uses the gym’s primary color. A booked time uses the primary color on its icon.

Today’s membership card uses 24px backdrop blur over a translucent surface in
dark mode, with a neutral border and subtle top edge. Light mode uses a solid surface. The gym’s
theme colors mark membership status and remaining time.

### CoreFitness mascot

The default mascot is the round plush gym character with a fabric headband from the Today
quick actions. Use `g-fitness-member/public/images/quick-actions/reading.webp` as the character
reference. The other illustrations in that folder show how the same character can change
pose and props for the activity. Keep its round silhouette, plush texture, headband, and
friendly face. Inside a gym, tint the art with that gym's theme.

The Today hero mascot holds a flag with the active gym's logo or initial. The mark is clipped
to a circle so square logo backgrounds do not show at the corners. Its eight poses
cover rest, blinking, waving, looking toward the orb, crouching, hopping, and tucking to dive.
It follows the existing AI Coach orb on either side as the member scrolls. When the orb is
absent, the mascot blinks and waves in place and scrolls away with the hero. Reduced motion
uses the still standing pose.

### Member Train workout

Train uses one fixed tab rail. Longer content scrolls inside the active tab. Workout shows
the program title beside the plush mascot’s looping six-pose dumbbell curl, with actual completion
in a separate segmented strip below. The current
workout has a single filled action, followed by links to the weekly plan and saved workouts.
The hero is labelled Your program and is one button with a clear chevron. It opens
a glass sheet with real completion progress, the next program day's exercise
preview, a View program details link and a pinned Start next workout action.
The routine/manual-workout row is independent and never silently starts a program
day. Re-read open-session state before starting from the sheet; continue an existing
workout instead of opening another. No program offers Find a program; a completed
program offers its details and other programs. Hide the hero if Programs is off.
When a workout is ready to start, a charge loops continuously around the Start button’s edge.
The charge stays off when reduced motion is enabled. Workout's ready Start action also
uses `WorkoutIgnition`: a soft 16px button with a smiling lightning buddy, a tiny
bolt orbiting its rounded edge, two short trailing arcs, staggered four-point sparks
and charging dots. Keep the perimeter smooth and the spark count low. The buddy
blinks, anticipates a small hop, then lands softly; pressing gives a tactile response.
All effects follow the gym action palette, leave the label
clear and never intercept taps. Busy, locked and Continue states do not run the effect;
reduced motion keeps the buddy still and hides the electrical layer. Other Start actions keep their existing edge
charge only. The effect uses scalable SVG/CSS, with no sprite downloads.
Classes shows the schedule count before the existing calendar. Coach shows upcoming
sessions and the coach’s photo when available. Train has a solid page background.
Workout uses rough, screen-printed lightning art on the Library tiles, tinted from
the gym’s primary and secondary palettes. The Workout page has
a low-opacity pattern of rounded bolts over its solid background. The widely spaced
pattern drifts from lower left to upper right and stays still with reduced motion.
The six Workout cards use translucent surfaces and a soft inset edge highlight so the
lightning can show through as a blur. Train cards keep neutral hairlines and use solid
surfaces in light mode.
The curl shows the mascot brace, strain through the lift, and lower the weight. The
sprite sits directly on the card and shows lightning at peak effort. Reduced motion
holds the starting pose.

### Exercise learning library

`/member/workouts` is the free Exercise library, not another programs screen.
Keep program cards and the AI week builder out of it. The Workout tab links here
as Exercise library with the description Guides, videos & resources. Default to
Guides; Resources contains credited external links and Saved is a reading list
with bookmarks only, without To do/Done groups or completion controls. Existing `?tab=exercises`, `?tab=library` and `?tab=saved`
links remain supported. Guides keep muscle filters, search and exercise media/cues.
Resources offer search, actual topic counts, video-link/other-link filters, level
matching and optional recommendations. Classify video links by known video hosts
or direct video files, never by guessing from the title. Use a compact learning
header, quiet segmented tabs, readable list cards and full-width search controls.
Keep browsing ungated, creator attribution and external destinations visible.
Use the supplied tutorial references for the compact centered header, underline
tabs and image-led layout. Guides opens with larger two-column muscle-group cards.
Each card opens a searchable full-screen guide page containing every guide in that category;
All opens the complete catalogue. Keep search and video/timed format filters inside
the full-screen page. It has no drag handle, swipe dismissal or visible background
edges. Exercise details replace its body rather than stacking dialogs. Back or
Close from a guide restores the list's query and scroll; closing the list restores
card focus without scrolling the library. Do not duplicate exercise lists below
the category cards.
The eight standard categories use original transparent athlete illustrations from
`public/images/muscle-guides/`, generated separately with the built-in image tool.
Use these assets only in the muscle-group cards and tint their monochrome ink with
the gym primary palette. Prompts are in `design/member-muscle-guides/PROMPTS.md`.
Custom groups use real exercise photos when available or a gym-colored glyph.
The filter control opens video/timed filters. Resources
uses a two-column staggered grid, while Saved uses readable thumbnail rows. Keep
saved-item previews out of Guides and Resources; the Saved tab owns that collection.
Hide scrollbars on horizontal topic/filter rails but
keep touch, wheel and keyboard scrolling available.
Center placeholder glyphs in preview frames with explicit flex alignment.
Keep all generated category artwork out of resource previews.
Do not restore completion UI from legacy saved-resource `done_at` values or delete
those values during a redesign.
Pin the library title and tabs together while content scrolls. Use the shared
Workout lightning theme and translucent, blurred cards in dark mode; light mode
keeps opaque readable surfaces. Reduced motion stops the background drift. Muscle
cards have an integrated name/count footer and one tap arrow, with subtle static
depth behind the artwork. Do not show the floating Back to top circle in the library.
Search fields use one neutral outer boundary, without an inner colored focus ring.
Saved reading rows use higher-opacity glass surfaces and stronger text contrast so
lightning does not compete with reading. Keep preview images contained in their
frames and preserve their aspect ratio. Light mode uses opaque surfaces.

### Member program deck

Programs uses its own compact Training library header, a large title and the actual
plan count. Present one program in front, with the previous/next programs behind it
at a smaller scale, offset and blur. Swiping, previous/next controls and arrow keys
cycle through every published program in the selected collection. Keep the following program first, real
progress, sources, levels, duration, covers and Premium labels. Only the front card
accepts taps or keyboard focus; opening it keeps the existing program detail route.
Gym and coach programs share the Gym collection; AI-created plans belong only to
Assistant. A downward card swipe selects Assistant and an upward swipe selects Gym.
Visible Gym/Assistant buttons provide the same choice, including for empty decks.
Assistant uses the active gym's secondary palette locally; Gym uses its primary.
The selected collection is reflected in the URL; returning from an Assistant
program opens that collection again.
Horizontal swipes browse within the current collection. Suppress taps after a
swipe. Use eased transforms and blur for the stack; reduced motion changes cards
immediately. Glass is translucent in dark mode and opaque/readable in light mode.
Use actual week counts as the graphic when a program has no cover.

### Program workout previews

Program detail uses a compact back header, a program summary, actual workout/week
counts and a horizontally scrollable week picker. Day cards expand to show their
real exercise list. Open the first unfinished day by default. Fetch each day with
`getProgramDayRoutine` so week-specific progression and timed targets match the
player; retain its existing base-workout fallback. Show sets, reps or seconds,
optional prescribed weight, rest and available previous-week notes. Never invent
exercises for a day with no published items. Offer a retry on read errors. Keep
enrolment, next-workout, per-day Start, completion and Leave behavior; Premium
programs retain their membership gate. Assistant program details retain the
secondary palette, including when opened directly.

### Routine source filters

Routines offers All, Yours, Coaches and Assistant filters with real source counts.
Member routines use source member, coaches use trainer and Assistant uses coach.
Keep the open-workout resume panel visible while filtering. Remove the old swipe
instruction line; preserve the actual swipe rails and accessible row action menus.
Swiping right reveals Delete and Edit on the left edge. Swiping left reveals a
single filled Start action on the right edge; an empty routine has no Start rail.
Align the resume panel, two equal-width actions and routine list to the same page
gutter. Use 14px section gaps, 12px panel corners, 16px panel padding and actions
at least 48px tall. Do not pull the list or actions outward with negative margins.

### Manual workout modes

Log a workout offers Train now and Already finished. Both use the guided player's
full-screen shell, gym-colored exercise backdrop, exercise navigation and numbered
set rows. Train now shows elapsed time and opens the routine player's full-screen
60-second rest timer after saving a set. Rest uses the shared countdown ring,
44px adjustment controls (±15 seconds), next-set preview and Skip rest action.
Minimizing keeps the countdown running in a full-width card; tapping it restores
the rest screen. Keep focus within the rest screen and make the underlying manual
page inert while it is open. Quick entry never starts a rest timer. Saving a set
reveals clear Add set, Add exercise and Finish workout actions; no routine is required.
Already finished accepts the actual date and optional duration, with one entry for
up to 20 identical sets. Different results can be added separately. Never substitute
the entry timer for a completed workout's duration.

Keep selected exercises and unfinished measurements in an account/session-scoped
phone draft, including exercises with no saved sets. Preserve drafts when switching
and reloading; clear them on completion or account/gym changes. Confirm before
finishing with unlogged measurements. Both modes reuse the guided completion
celebration and its real saved statistics, personal records and server-paid points.
Unknown duration stays unknown; failed saves stay in the logger. Keep light surfaces
opaque and disable decorative motion when reduced motion is enabled.

### Exercise picker categories

The shared member and trainer exercise picker offers All and muscle group buttons
above its scrolling results in a three-column grid. Each category shows its catalogue
count; selection uses the gym color, an inset edge and a checkmark. Display muscle
names as words, including Full body. Categories come from the supplied exercise catalogue.
Search narrows the selected category; reopening resets to All. Keep category touch
targets at least 44px and avoid opening the phone keyboard until search is tapped.

### Member routine editor

New and existing member routines share Workout's drifting lightning, gym colors and frosted
header. Exercise names wrap above 44px order and remove controls. Sets use a full
width stepper; reps and optional weight share a row. Timed exercises retain a
Seconds field beside Sets. Recovery sits below a separator. A fixed save bar above
the navigation shows exercise and set totals. Light mode uses opaque surfaces;
reduced motion stops the background. Scope these rules to `.member-routine-editor`,
leaving the trainer editor unchanged. Group the routine name and exercise list in
frosted panels. The empty list explains adding movements, with a themed picker
directly below it. New routine uses the same fixed save bar and target controls as
Edit routine; blank/invalid routines stay unsavable. Keep the assistant orb above
the save controls. Picking appends a movement and clears the picker.

Member editors offer a remembered List/Tiles preference. List shows compact rows;
Tiles shows two summary cards per row. Targets expands a card to expose all
existing fields and order/remove controls, spanning both columns in tile view.
Adding an exercise opens its targets. Timed cards keep seconds and rest fields.

Add weight opens a preview sheet for all currently weighted rep-based exercises;
each rep-based card also has a specific Weight shortcut. Members can change the
selection and enter a positive kg increase or choose a preset. Unweighted exercises
are opt-in; timed exercises are excluded. Applying changes only the draft targets;
Save routine persists them. Past logs are never rewritten. Preserve decimal kg
values and the original reps, sets, time and rest unless explicitly edited.

### Member routine rows

Routines shares the Workout tab’s drifting lightning and frosted dark-mode surfaces.
New routine and Log a workout sit above the list, with Resume workout leading when
a session is open. The revealed Start action shares Workout’s continuous edge charge.

Keep the frosted Routines header. Give each row a right-aligned duration and source label,
separate exercise and set counts, and last-done text when available. Swipe an individual row left
for Edit or right for Delete and Start. Reveal one row at a time. Tapping a closed row
or using its More button opens the action sheet. Its header shows the routine summary,
with Start workout above Edit and Delete. Delete always asks for confirmation.
The action sheet also lists every exercise in saved order with sets, reps or timed
seconds, optional weight and rest. Keep long names wrapped and the complete list
scrollable; never truncate the routine to a preview count. Empty routines explain
that exercises can be added in Edit. Delete confirmation stays separate from the list.
Use a solid themed surface on moving rows so the actions stay readable as they appear.
Short flicks can open a rail, and a reverse drag closes it. Keep vertical scrolling
available and remove the settling transition with reduced motion.
Keep the action rail square and flush with its row. Use hairlines to separate the saved rows.
Clip each swipe rail to the revealed area during the drag and settling transition.

### Member workout log

Before a session, use an open composition with no surrounding card: a large original
halftone headband mascot, a short heading and description, one Start workout button,
and the autosave note below. Tint `workout-log-mascot-ink.webp` using the gym primary
palette. Keep the illustration static and resize it for shorter phones. Artwork
generation prompts are in `design/member-workout-log/INK-PROMPT.md`.
During a session, focus on one exercise using the guided player's backdrop, large
exercise title, exercise navigation and numbered glass set rows. Choosing an exercise
is a separate step. Saving a set closes the entry form; Add set reopens it for the same
exercise, while Add exercise explicitly starts another choice. Restore recorded sets
when resuming and allow navigation back to earlier exercises. Keep timed fields,
custom exercises, optional weight and individual set saving. Log set is the filled
action during entry; Add exercise becomes the filled action after a set is saved.

### Member weekly planner

The overview fits a phone viewport without page scrolling. Use a continuous two-column,
two-row grid flush with both screen edges, square corners and shared hairline dividers.
Tiles show real statistics for training days, assigned workouts, reminder time and weekly
visits. Keep Gym plan's background static and opaque. Tint the approved Workout halftone artwork with the active gym primary palette.
The weekly summary balances visits on the left with a goal ring and next saved training
day/time on the right. Keep gym colors on quiet labels and filled arrow circles. Use real figures beside four original rough halftone illustrations matching Workout, with no
mascots or glossy object illustrations. Use `planner-ink/calendar.webp`, `workouts.webp`, `reminder.webp` and `progress.webp`
for the four distinct subjects; never substitute the Workout atlas. Apply the gym
primary ink through the same multiply/mask treatment used by the Library tiles.
Each tile opens a dedicated Nocturne sheet. Days keeps weekday presets and the month
calendar; workouts keeps the day assignments; reminder keeps presets and the AM/PM time
picker. Weekly overview shows check-ins, streak and the plan explanation. The main Save
plan action persists drafts across sheets. Closing a sheet does not save. Honor gym
colors and reduced motion, and keep light surfaces opaque. The reminder deep link opens
its sheet directly.

Planner sheets use one title, a quiet hairline and a pinned Done action with an explicit
draft note. Training days leads with the selected count and recurring-day summary, then
tall weekday toggles and solid, low-emphasis presets. Workouts uses full-width day rows
with a weekday marker, routine name and exercise count. Reminder leads with a large
tappable time and quiet presets. Weekly overview shows visit/streak figures before the
week marks; put the longer plan explanation behind a disclosure. Keep these styles
scoped to `.gym-plan-customize` and preserve the main Save plan action.

Give each sheet a gym-tinted halftone masthead using the corresponding original planner-ink image.
Training days pairs an oversized count with its recurring schedule. Workouts shows
assignment progress and a weekday strip before the vertical day timeline. Reminder
pairs its large editable time with a functional clock dial that follows the selected
time. Weekly overview pairs a true goal ring with visits and streak figures. Keep
these graphics static, reflect real draft/saved values, and use pale surfaces in light
mode. Do not replace these with mascots or glossy decorative object illustrations.



### Member Check in sheet

The Check in sheet slides up from the bottom navigation. Swipe its handle up to expand, or down
to collapse and close. The QR stays centered and the footer stays within reach on short screens.
On settle, the plush mascot peeks over the right corner in six separate sprite poses. It blinks
while idle, ducks during a swipe, and stays hidden for that opening if tapped. Inside a gym the
sprite takes the gym's theme color. Reduced motion shows a still peek.

### Today calendar streak

A rounded cartoon flame spans the calendar card behind the streak row, rising along both sides
with low flames and less opacity behind the text. Without an active streak it is gray and still.
When active it uses the gym's primary color and the shapes gently bounce and curl with CSS.
Reduced motion holds the lit artwork still. The selected day's agenda
is above the date grid and uses the header's 24px backdrop blur in dark mode. Light mode keeps
the agenda background solid.
The selected day is a 100px summary button. It opens a scrollable GlassSheet with all entries
for that day, so a busy schedule never changes the calendar layout.

### Today pinned announcement

Member Today uses a gym-colored glass notice with a 36px announcement emblem,
20px headline, readable 14px message and a separated footer. A quiet pinned label
balances the single 44px-high “View update” action. Hiding is a 44px top-right
control, available only when the gym allows it. Actual attached images stay above
the headline; no attachment means no image placeholder. Light mode uses an opaque
surface, and reduced motion removes the arrival animation and press transitions.
The trainer's existing announcement presentation is unchanged.

### Today quick actions

After the next steps, Today uses 178px wide shortcut cards with 108px illustration panels.
The same plush gym mascot appears in five activity scenes, with a tint from the gym's primary color.
The five source images were regenerated with darker neutral headbands and props,
while plush bodies remain pale. Apply the normal color blend to these sources;
do not multiply a dark color over the whole body or add selective polygon masks.
Prompts and provenance are in `design/member-quick-actions/REGENERATION.md`.
Dark cards use the Today header's 24px backdrop blur and a translucent surface. Light cards use a solid surface.
The row moves left at 24px per second and can be swiped in either direction. The pressed card
gets an inset vignette. The row resumes after touch or wheel scrolling settles. Keyboard focus
pauses it, and reduced motion keeps it still.
Cards use the gym theme and link to existing member features.

### Today: illustrated gym updates button (2026-12-01)

Owner selected the illustrated video player, megaphone and community bubble mockup for
`GymUpdatesPanel`. Keep the existing position and dialog behavior. Use a solid surface,
theme border, HTML title and subtitle, and an Explore text action. The neutral transparent
`gym-updates-art.png` is tinted with the gym's primary and secondary variables, like the
Library artwork. No invented unread badge, feed preview, or new filled action. At 393px the
button is 164px tall with text on the left and decorative artwork on the right. No entrance
animation added. Reference mockup is in the design chat; isolated exploration is in `design/member-gym-button/`.

The panel header uses the plush mascot from the approved `design/member-gym-updates-mascot/`
preview. The six-pose sprite starts when the panel opens. The mascot looks down at the tablet,
reaches, presses play and reacts. The tint comes from the gym's primary color. Reduced motion
shows the resting pose.

How the two apps are styled, and the traps that have already cost time. CLAUDE.md keeps only the
load-bearing rules; this is the full picture.

## Two different Tailwind majors

- **Admin — Tailwind v3** via `@tailwind` directives. `postcss.config.js` points at
  `tailwind.config.cjs`; the sibling `tailwind.config.js` and `test-out.css` are dead and not
  loaded. v3 has **no cascade layers** — ordering is plain source order + specificity.
- **Member — Tailwind v4** via `@import "tailwindcss"`, no `@config`, **no config file at all**.
  It was deleted because it was silently ignored: every class defined only there emitted *no CSS*,
  so `bg-dark` / `text-yellow` / `primary-start` rendered transparent or inherited white for
  months. v4 orders layers `theme, base, components, utilities`, and **unlayered author CSS beats
  every layer regardless of specificity**.

**If a class looks like it does nothing, it probably does nothing.** Verify against the built
bundle, not the source:

```bash
npm run build && grep -o '\.the-class[^{]*{[^}]*}' dist/assets/*.css
```

## Tokens

CSS custom properties in each app's `src/index.css`. Used as
`style={{ color: 'var(--color-primary)' }}` or `className="bg-[var(--color-surface)]"`. Never
reach for `brand-*` / `dark-*` classes — they do not exist.

| Token | Value | Note |
|---|---|---|
| `--color-primary` | `#7C3AED` | violet |
| `--color-secondary` | `#F59E0B` | amber |
| `--color-bg` | `#08080E` member, `#0F0F1A` admin | member is deeper on purpose |
| `--color-surface` / `-raised` / `-high` | `#12121C` / `#191826` / `#221F33` | member; `-high` is for a card on a raised panel |
| `--color-border` | `#26243A` | lifted with the surfaces |
| `--radius-card` / `-panel` / `-btn` | `16px` / `24px` / `99px` | |
| `--shadow-panel` | `0 8px 28px rgba(0,0,0,.55)` | cards read as lifted, not outlined |

The apps' backgrounds differ deliberately. The reference design gets its separation from white
cards on light grey; the dark equivalent needs the background pushed down and the cards lifted, or
every surface merges into one.

## Member layout: one rhythm, one edge, two surfaces

Added 2026-09-14, after a screen-by-screen pass at 393x852. The member app had
no shared page structure and it showed: `space-y-6 pb-4` on Home, `space-y-5` on
Profile, `space-y-3` inside Rewards; section labels that were uppercase Anton on
one screen and small bold sentence case on the next; and content running under
the floating dock because the scroller reserved 24px for a bar 90px tall.

**The four rules, and where they live:**

| Rule | Enforced by |
|---|---|
| One rhythm — `--stack` between sections, `--stack-tight` within one | `<Page>`, `<Section>` in `components/ui/page.tsx` |
| One left edge — the gutter is set once, in the layout | `Layout.tsx`, `--gutter` |
| Two surfaces — page, then card. An inset is a **tint**, not a third card | `insetStyle` in `Card.tsx` |
| One clearance above the dock | `<Page>`, `--dock-clear` |

**`--dock-clear` is the load-bearing one.** The nav floats above the scroll
container, so the scroller must end above it — 64px of bar, the check-in bump
that rises out of it, and the home indicator. A screen with its own footer
(Track, the assistant) passes `dockClear={false}` rather than fighting it.

**When two blocks cannot share a left edge, draw the line.** On a 393px screen
there is no room to indent a card's body to clear a 48px emblem, so
`LevelProgressCard` puts a hairline under its header band instead. An
almost-alignment reads as a mistake; a stated boundary does not.

**The trainer app is on the same system** (2026-09-15). It had been left on the
old spacing when the member screens moved over, so the two halves of one binary
had different gutters and the trainer's dock still sat on their content. All
eight trainer pages use `<Page>`, and `TrainerLayout` takes its gutter from
`--gutter` like the member shell.

**`createPortal` is called when the modal opens, never on every render.**
`document.getElementById('modal-root')!` from a render body throws *"Target
container is not a DOM element"* on a cold load into that route — the root
belongs to PhoneChassis, an ancestor, and nothing is committed yet. The member
screens got away with it by writing `{open && createPortal(...)}`; the trainer's
Settings and Availability called it unconditionally and **crashed to a blank
screen on a refresh**. Guard on the dialog's own flag.

**The type floor is 12px and 66 places were under it** — 10px and 11px labels,
one at 9px. This is read at arm's length, in a gym, often mid-set.

### The bento grid — `Bento` / `BentoCell`

Added 2026-09-15 for Book a Session, which was a stack of identical full-width
rows: honest, and completely flat. Every class looked exactly as important as
every other, so a fortnight of timetable read as a spreadsheet. A bento gives a
screen a hierarchy it can state in **layout**, which matters here because the
palette is deliberately two colours and cannot carry emphasis on its own.

- **Two columns, never three.** At 393px with a 20px gutter a third column
  leaves ~105px a cell, which is narrower than "Intermediate" at the 12px floor.
  The floor does not move; the column count does. (The PT slot grid is the one
  exception at three columns — a slot is a time and a length and nothing else.)
- **`wide` is an inline `gridColumn`, not `col-span-2`.** A class name has
  emitted no CSS in this app before, and a span that silently does nothing
  leaves a grid that is merely ugly rather than broken — so it would ship.
- **Hierarchy has to be real.** On the timetable the wide cell is the day's
  *first* class, because the next thing happening is what a member opened the
  screen for. It is deliberately **not** the recommended class: a filter can
  empty "recommended", and a day always has a first.
- **Never end a grid half empty.** With an odd tail, the last cell widens. A
  half-width hole at the bottom of a day reads as a missing class.
- **Cells stretch to the tallest in the row** (grid's default), so push each
  cell's action to its own bottom with `mt-auto` and a row of buttons lines up
  however unevenly the names above them wrap.
- `RingStat` takes `wide` too, so a gauge can sit in a bento — and its existing
  contract holds: **omit `fraction` and the ring is a bare track**, because a
  roster has no ceiling to be a fraction of.
- **`cols={3}` only for icon-and-label cells** (`NavTile`), where 110px is
  plenty and three-up is what stops six destinations from taking three rows.
  Both column counts are literal class names in a conditional, never
  `grid-cols-${n}` — Tailwind emits CSS only for names it can see, so the
  template would produce a grid with no columns at all.

**A rail was the wrong shape for a fixed set of six.** Book a Session carried
its six sibling destinations as a scrolling chip rail; two sat off the right
edge with the second sliced down the middle, which reads as a screen that has
not finished loading rather than as something you can swipe. Six is a number you
can simply show: three across, two rows, `NavTile`, violet because navigation is
structure and amber on that screen belongs to Book. A rail still earns its place
where the set is genuinely open-ended (`CategoryRail`), where the cut tile is
the affordance rather than a defect. `LinkRail` was deleted with its last
caller.

### A tile that only labels a destination is a tap that teaches nothing

The Membership tab was four `NavTile`s on an otherwise empty screen: My plan,
Payments, Attendance, CORE Points. It named its four destinations and stated
nothing — not the plan, not the expiry, not the balance, not whether the
membership was frozen — while the member opening that tab is asking exactly
*what is the state of my membership*.

Every cell now carries a real number **and** is the route to the screen that
number belongs to, so there are no bare navigation tiles left on it. Four
destinations, four facts, and the same wide/pair/wide bento as Book a Session.

It does **not** repeat Home's card. Home's violet panel is the member's
identity — name, photo, QR, today. This is the account: no QR, no name. The plan
state appears on both because it answers two different questions, and the rest
of the card does not.

The screen is short, and that is allowed. Filling the space would have meant
repeating the plan's included/excluded list from Home, and this project renders
nothing rather than a placeholder.

### The dock label must not be the thing that shrinks

"Membership" rendered 51px wide against the 75px it needs and was clipped to
"Member" with no ellipsis. The `max-width: 84px` cap looked like the culprit and
was not — it was never reached. `.dock__side` is `flex: 1 1 0` so each half is
exactly half the bar whatever is in it, and the only shrinkable thing inside the
active pill was the label itself.

`flex-shrink: 0` on `.dock__label` fixes it: the inactive sibling is an icon with
a 42px floor and gives up its padding instead. The cap is now 110px, and exists
only to give the reveal something to animate to. **Measure it rather than eyeball
it** — at 393 and 360 the label renders at its full width, the dock does not
overflow, and the check-in button stays dead centre (`fabOffCentre: 0`), which is
the regression the two-equal-halves layout exists to prevent.

### An interview is not a form — `StepFlow`

The plan builder asked its six questions as six bordered cards stacked on one
scroll, each with a small label and a row of 28px chips. Everything was correct
and it read as a form to fill in. The same six questions in the app's own
onboarding shape — progress across the top, one question in the display face,
full-width targets, Back and Next — read as an interview, which is what the
feature actually is.

`StepFlow` portals to `#phone-overlay-root`, so the questions sit over whichever
screen was already mounted and closing returns to it with nothing re-fetched.
The page underneath therefore has to be **unconditional**, not another branch of
the step machine: a flow that opens over nothing closes onto a blank screen.

**Omit `valid` for an optional step** — that is what turns Next into "Skip". The
final step always shows the submit label instead, so do not assert on "Skip"
there; assert that an empty answer does not block submitting.

### A card that looks like a control must be one

Challenges drew a full card — picture, title, description, points, days left —
and made a 60px pill the only tappable thing in it. Tapping the title did
nothing, which on a phone reads as a broken screen rather than as a card with a
button on it.

The card is the button now. Three rules came out of it:

- **Only in the safe direction.** Joining is the whole-card tap; leaving keeps
  the small deliberate pill. Joining is additive and undone by one tap; leaving
  gives up a place in something you may be seven sessions into, and a stray tap
  while scrolling should not do that.
- **The pill stays either way**, as a `<span>` when the card around it is the
  control. It is the visible affordance, not the target.
- **Never a `<button>` inside a `<button>`.** Invalid HTML, and the inner one
  swallows the outer's clicks in exactly the corner a member aims for.

### Back undoes a step; it does not navigate

Five member screens hardcoded `navigate('/member/home')` behind their back
arrow. Once the Training grid shipped, opening Progress from it and pressing
back landed the member on Home — a screen they had never been on. The arrow was
taking them somewhere rather than undoing what they did.

The house pattern, which five other screens already used:

```ts
window.history.length > 1 ? navigate(-1) : navigate('/member/home')
```

The guard matters: a cold load into the route (a notification, a bookmark) has
nothing behind it, and Home is the right floor. Verified by walking the route in
a browser — `scripts/back-navigation-check.js`, not by reading the handler.

**A screen with its own inner scroller still owes `--dock-clear`.** `<Page>`
applies it; a hand-rolled `flex-1 overflow-y-auto` does not, and the dock floats
over whatever the scroll ends on. Progress reserved 16px under a dock 116px
tall. Measure it by scrolling to the end and comparing the last text node's
bottom against the dock's top — at rest, a floating dock sits over mid-page
content on every scrolling screen, so a hit test at `scrollTop: 0` proves
nothing.

## Colour convention

**Amber = primary action. Violet = selection and structure.** Home's "Book a Session", "Save goal"
and Login's submit are amber; role pickers, selected tabs and progress rings are violet. The
bottom nav's centre check-in button is the only amber thing in the nav, on purpose.

## Typography

- **Body is Inter. Headings opt into `.display`** — Anton, uppercase, one weight (400 *is* the
  heavy cut). Never apply it globally: a member's own name or a long class title squeezed into
  all-caps condensed reads badly.
- **Type floor is 12px** (`text-xs`). No `text-[8px]`…`text-[11px]` — this ships on a phone.
- Inputs are ≥16px where the on-screen keyboard appears, or iOS Safari zooms the viewport on focus.

## Components (member app, `src/components/ui/`)

| Component | Notes |
|---|---|
| `Card.tsx` | `panelStyle` (a style object, because half the call sites are `motion.div`s), `insetStyle`, `<Card>`. Used to be a `const panel = {…}` copy-pasted into 13 files. |
| `Field.tsx` | `Field` + `TextInput`/`Select`/`TextArea`/`FieldError`. Controls carry `.field-input`, defined in `@layer components` so a caller's `className="py-3"` still wins. **A placeholder is not a label** — it only renders while empty. |
| `Skeleton.tsx` | `SkeletonList` is the standard loading state. Never a centred "Loading…"; it collapses the layout then snaps it back open. |
| `SectionHeader.tsx` | Uppercase display title + a muted line. That muted line is where a screen explains itself. |
| `StatCard.tsx` | Big figure + unit + optional `Pill`. `value` takes a string so a screen can pass an em dash — never a zero standing in for "unknown". |
| `ListRow.tsx` | Tinted icon tile, title, subtitle, and either a value or a chevron. Never both. |
| `WeekRings.tsx` | Sun→Sat. A ring fills only where an `attendance` row exists. Four states: visited (violet + check), today (amber; a halo pulses **only until** the visit lands), missed (past, empty, full opacity — a rest day is not a failure), upcoming (dimmed, so an empty Saturday on a Tuesday doesn't read as a missed session). Staggered spring entrance, gradient connector filling to today, and a footer that appears only once there is a real visit to count. Honours `useReducedMotion`. |
| `StepFlow.tsx` | One-question-per-screen wizard behind every "log a…" flow, plus `BigNumberInput` and `ChoiceTile`. Steps without `valid` are skippable and read "Skip" while empty. |
| `Avatar.tsx` | Photo → initials fallback, `onError` → initials. |
| `CheckInSheet.tsx` | The QR, openable from anywhere. Refuses to show a live code to an expired membership or someone already checked in. |

### BigNumberInput

Native number spinners are suppressed app-wide — two ~8px targets nobody can hit on a phone, and
they steal width from the value. The ± buttons replace them at 48px, stepped per field (half a
kilo, five minutes). They **seed from the member's own last reading**: a first tap on an empty
field jumps there rather than crawling from zero. Nothing is ever pre-filled — the seed applies
only on a deliberate tap, into an editable field that still needs Save.

## Admin modal forms

`components/ui/FormField.tsx` — `FormField` (label + `required` + `hint` + inline `error`),
`SectionLabel`, `FieldDivider`. Used by the Members, Trainers and Events modals.

**A placeholder is not a label**, same rule as the member app's `Field.tsx`. The Events New Event
modal proved it: five unlabelled inputs whose placeholders vanished on typing, so a filled-in form
was `test / test / date / test / 30 / 60` with nothing saying which of `30` and `60` was the
capacity and which the duration. Requirements were also typed into the label string (`"First Name
*"`), which meant the star could be — and was — left off fields that were in fact required; it's a
prop now.

Convention across all three: **raised panel (`--color-surface-raised`), inset inputs
(`--color-bg`)**, amber section labels, a validation error that *replaces* the hint rather than
stacking under it, and destructive actions through `ConfirmDialog` — never `window.confirm`, which
Events was still using for Cancel and Delete.

## Native pickers — `color-scheme: dark`

`:root { color-scheme: dark }`, **unlayered**, in both apps' `index.css`. The date picker
calendar, the time spinner, `<select>` dropdowns, scrollbars and autofill backgrounds are browser
*chrome*, not page content — no stylesheet can touch them. Without this declaration Chrome assumes
light and drops a **white calendar panel over the black app**, which is exactly what the admin's
New Event modal did: the member app had the declaration since its redesign, the admin never got it.

**Do not add `filter: invert(1)` to `::-webkit-calendar-picker-indicator` alongside it.** The two
cancel: under a dark `color-scheme` Chrome already paints that glyph light, so inverting turns it
black again — invisible on `--color-bg`. The invert is the fix for a *light*-scheme app. The member
app carried both for a while; only the `opacity` is ours now.

Verify with `getComputedStyle(dateInput).colorScheme === 'dark'` on the **input**, not just on
`:root` — the used value on the control is what the UA paints the popup from.

### Admin uses its own pickers instead

`color-scheme` picks dark or light and **nothing else** — the grid, the type, the blue selection,
the "Clear / Today" links and the month dropdown are Chrome's, differ per browser, and cannot be
themed. So the admin renders its own: `DatePicker.tsx`, `TimePicker.tsx`, both on `Popover.tsx`.

- Values stay **`'YYYY-MM-DD'`** and 24-hour **`'HH:MM'`** — byte-identical to what the native
  inputs produced, so no caller changed.
- Dates are built and compared as local Y/M/D parts. `new Date('2026-08-19')` parses as **UTC
  midnight**, the same off-by-one `toISOString()` causes in the other direction.
- **The panel portals to `document.body`.** Both modals scroll (`overflow-y-auto`), and a panel
  positioned inside one is clipped by it. Position comes from the anchor's rect, recomputed on
  scroll in the **capture** phase — a scroll inside the modal body never reaches `window`.
- Closing listens on `mousedown`, not `click`: a click listener fires before a button inside the
  panel gets its own event, so every pick would be swallowed.
- Six fixed week rows, always. Five would make the panel change height while paging, moving the
  buttons under the cursor.
- Member DOB opens on the **year grid** (`startView="year"`) — paging month-by-month to 1998 is
  300 clicks.

The **member app deliberately keeps the native pickers.** It is a phone app, and the OS wheel
picker is touch-optimised and already familiar; a custom popover is the wrong call there.

## Focus rings

**Unlayered in member, `:not(:focus-visible)`-scoped in admin.** Both were got wrong twice. The
reasoning is commented in both `index.css` files — don't "tidy" either without tabbing through the
app afterwards. Two specifics worth keeping in mind:

- Tailwind's `transition-all` animates `outline-color`, and Chrome **cannot interpolate away from**
  the UA's `-webkit-focus-ring-color` keyword — it pins the start value and the ring renders
  permanently **white**. The member rule re-lists `transition-property` without `outline` to opt out.
- An **inline** `border` or `outline` on a component outranks every stylesheet rule, so a
  `:focus-within` colour on that element can never apply. `.bignum-panel` keeps its base border in
  CSS for exactly this reason.

## Navigation

Both roles use an **in-flow bar**, never a floating dock (the `.dock` pill and its CSS are gone).
Members: `TabBar` — Today · Train · You · More and the check-in block. Trainers (2026-09-18):
`TrainerBottomNav` — Home · Members · Schedule · Bookings · Profile, drawn the same way, no check-in.
Each tab root gets a header (`TabHeader` / `TrainerTabHeader`): greeting and photo on the first tab,
title with the bell and Settings elsewhere, then the eyebrow and a rail of plain icon pills.
`memberNav.ts` and `trainerNav.ts` own the tabs, the path rows that light them, and the rails.
Trainer pages are built from the same kit (`noc.tsx`, `Field`), their overlays are `GlassSheet` or
`Modal`, and `DateRail` uses the orb cells of the member week marks.

The trainers directory **lost its nav tab** to make room. It is reached from Home's shortcuts and
the Book screen's "Coaches" button. If you remove both, put the tab back — a routed page nothing
links to is a page nobody visits.

## Popovers inside a scrolling modal

`g-fitness-admin/src/components/ui/Popover.tsx` — used by the admin date and time pickers, which
open inside modal bodies that are themselves `overflow-y-auto`.

Three things are load-bearing:

- **It portals to `document.body`** and positions from the anchor's `getBoundingClientRect()`.
  Rendered in place, it would be clipped by the modal's own scroll container.
- **The scroll listener is capture-phase** (`addEventListener('scroll', place, true)`). Scrolling
  the modal body never reaches `window`, so a normal bubbling listener leaves the panel floating
  where the anchor used to be.
- **It closes on `mousedown`, not `click`.** A document-level `click` listener fires before a
  button *inside* the panel receives its own event, so the panel closes and the click lands on
  nothing.

It also measures before painting (`visibility: hidden` until placed) and flips above the anchor
when there is no room below, clamping to an 8px margin so it is never partly offscreen.
`zIndex: 300`, above modals at `z-50` and `z-[200]`.

## Animation you are allowed to depend on

**`requestAnimationFrame` does not fire on a page that is not compositing** — a background tab, a
locked phone, or this harness's browser pane when it is not displayed.

**CSS transitions freeze there too.** This page used to say a CSS transition was a safe substitute
for rAF. It is not, and the correction cost a bug: measured on a hidden page, a plain
`transition: opacity 200ms linear` driven from `0` to `1` still read `opacity: 0` **900ms later**,
with `getAnimations()[0]` reporting `playState: "running"` and `currentTime: 0`. The transition is
registered and simply never advances, exactly like rAF.

So the only mechanism you may depend on is **`setTimeout` plus a direct state write**. And the
stronger rule, which does not depend on remembering any of this:

> **Nothing whose visibility or correctness matters may be gated on an animation having run.**

Render the final value, then let an animation decorate it. The first draft of `ProgressRail`'s
streak card faded in from `opacity: 0` on a timer — on a non-compositing page that is a card
permanently at zero opacity, holding the one number the component exists to show. Same failure
shape as the `AnimatePresence` dialog that animated to `opacity: 0` and never unmounted.

Corollary for SVG: **a transitioned presentation attribute is worse than an untransitioned one.**
`BodyMap`'s selection ring set `stroke-width` to `2.5` and transitioned it; the attribute read
`2.5` while `getComputedStyle` read `1px` forever, so the tap had no visible effect. Tap feedback
snaps; only the decorative `fill` is allowed to ease.

Framer Motion remains decoration only.

## Framer overwrites `transform`, so never centre with it (admin only)

The admin global-search palette shipped sitting half its own width right of centre. It used the
ordinary Tailwind idiom `fixed left-1/2 -translate-x-1/2`, and Framer Motion animated `y` and
`scale` on the same element. Framer writes `transform` **inline, every frame**, which replaces the
class's `translateX(-50%)` — leaving `left: 50%` with nothing pulling it back.

Measured on the live page: the old markup was 0px off with no transform applied and **+340px off**
the instant a Framer transform landed — exactly half the 680px panel.

**This can only happen in the admin app**, and the reason is the v3/v4 split:

| App | Tailwind | `-translate-x-1/2` compiles to | Survives Framer? |
|---|---|---|---|
| `g-fitness-admin` | v3 | `transform: translate(var(--tw-translate-x), …) rotate(…) …` | **No** |
| `g-fitness-member` | v4 | `translate: var(--tw-translate-x) var(--tw-translate-y)` | **Yes** |

`translate` is a separate CSS property that composes with `transform` rather than competing with it,
so the member app's former centered Framer overlays measured a 0px shift in the built bundle.
The current Check in sheet opens from the bottom with CSS motion.

Two fixes, both in use:

- **Let a flex parent do it.** `GlobalSearch` centres inside a `fixed inset-0 flex justify-center`
  wrapper and the animated panel carries no positioning transform at all. Preferred: layout stops
  depending on an animation library entirely.
- **Hand the offset to Framer.** `style={{ x: '-50%' }}` instead of the class — Framer composes it
  into the transform it already owns. Used by the `AdminLogin` glow orbs, which animate `scale`.

An element animated with `opacity` only is unaffected (Framer never writes `transform`), which is
why the `AdminLogin` scroll indicator still uses the class and still measures 0px off.

**The general rule: anything Framer animates must not also be load-bearing for layout.** Same family
as the `AnimatePresence` exit problem — treat Framer as decoration, never as positioning.

## Admin pages fill the window, and page by what fits (admin only)

A fixed page size is wrong on nearly every screen: twelve cards on a five-column grid is 5 + 5 + 2
with half a screen of nothing below. Lists and card grids on Members, Trainers, Payments, Credentials
and Activity take their page size from the space they are given.

- **The page is exactly the window's height**: `h-[calc(100vh-7rem)] flex flex-col` — the header is
  4rem and `<main>` pads 3rem, so `5rem` overran by 32px on every such page. The list sits in a
  `flex-1 min-h-0 overflow-y-auto` box and the pager comes after it, pinned to the bottom edge.
- **Fit pages (2026-10-11/12, the owner's rule: no page scroll, no dead space).** The root is `rd-fit`,
  the body `FitBody` (main column + 320px rail, each scrolling itself) or `rd-fit-two` / a card with
  `rd-fit-fill`; a table passes `boxRef={fit.ref}` from **`hooks/useFitRows.ts`**, which pages by
  the rows that fit (the box's height over the **median** natural row) and returns `rowHeight` so
  the last row meets the footer. A table must also fit sideways — cap long cells (`max-w-[…]
  truncate`) and make secondary row actions icon buttons with an `aria-label` and `data-tip`.
  `useFillGrid` (card grids) is gone with the Payments tiles it served.
- **Stretching tiles pass `tileHeight`.** Credentials' rows share the height (`repeat(rows, 1fr)`)
  so the certificate previews grow; measuring a stretched tile only reports the current row count
  back, so it counts from the card's minimum instead and uses the returned `rows`.
- **A server-paged list** (Activity) measures the same way and passes the size as `limit`/`offset`;
  while its skeleton shows there is nothing to measure, so the last row height stands — falling back
  to an estimate there would change the size, refetch, show the skeleton, and loop.
- **Revenue and the Schedule board** fill by flex instead: chart heights and bar strips are
  percentages of the panel, never fixed pixels.

## Tab switches must not flash, or lose your place

Two separate defects, both reported from a real phone, both fixed in the shells rather than page by
page.

### The flash: `lib/pageCache.ts`

Every page switch re-mounted a screen with empty state, painted skeletons, then popped content in.
The cache seeds `useState` from the last render of that screen, so a revisit paints immediately and
refetches quietly behind it.

```ts
const cached = readCache<T>(KEY);
const [data, setData] = useState(cached ?? null);
const [loading, setLoading] = useState(cached === undefined);
const revisit = useRef(cached !== undefined);
useEffect(() => { load(revisit.current); }, [load]);   // `quiet` on a cache hit
```

Three rules it depends on:

- **Pass `quiet` on a cache hit.** A loud refetch sets `loading` back to true and reintroduces the
  exact flash the cache exists to remove.
- **Memory only, never `localStorage`.** It is keyed by *screen*, not by user, so a cache that
  outlived the process would hand the next person the previous member's Home. `logout()` calls
  `clearPageCache()` — the same shape of leak as the push subscription that used to survive sign-out.
- **Guard the error branch.** `if (!cancelled && !cached) setError(…)`, and likewise for any
  `setState(null)` in a `catch`. Blanking a populated screen on one dropped packet reads to the
  member as having *lost* something.

Components that fetch for themselves need their own entry, or they keep flashing on an otherwise warm
screen — `LevelProgressCard` was the last one, measured as a lone `h-44` skeleton on a filled Home.
Where two screens render the same query they **share one key** (`TRAINER_OVERVIEW_CACHE_KEY`).

### The lost scroll: `hooks/useScrollMemory.ts`

Scrolling Home, switching to Booking and coming back put you at the top. **The browser cannot help
here** — native scroll restoration applies to the *document* scroller, and nothing scrolls the
document: `<main>` scrolls inside a `100dvh` chassis.

A single `scrollTop` write does not work either. It clamps against the short skeleton that is on
screen at that instant and the offset is lost the moment real content makes the page taller. So the
hook re-applies the target on a **`setInterval`** while content settles — not `requestAnimationFrame`,
which does not tick on a page that is not compositing.

It stops as soon as it lands with room to spare, and yields immediately to a real user gesture:

```ts
const INPUTS = ['touchstart', 'wheel', 'pointerdown', 'keydown'] as const;
```

All four are needed. With only `touchstart`/`wheel`, dragging the scrollbar or pressing space fought
the restore loop and dragged the view back for a whole second. Positions are memory-only and cleared
in `logout()` alongside the page cache.


## An exiting dialog keeps eating taps

`#modal-root`, `#phone-overlay-root` and the other portal roots are
`pointer-events: none`, so anything portalled in has to opt back in. The obvious
place to do that is the dialog itself:

```jsx
<AnimatePresence>
  {isOpen && <motion.div exit={…} className="absolute inset-0 pointer-events-auto">…}
</AnimatePresence>
```

That is wrong, and it is wrong in a way nothing on screen reveals.
**AnimatePresence keeps an exiting subtree mounted until its exit animation
completes**, and on a page that is not compositing — a backgrounded tab, a locked
phone, this harness — the animation never completes. The dialog stays in the DOM
at `opacity: 0`, full-screen, still claiming pointer events, and silently
swallows every tap on the screen underneath.

Measured after pressing Close: `StepFlow` left one such node; `Modal` left
**fourteen** descendants still reporting `pointer-events: auto`, 2.5 seconds
later and indefinitely.

### Deriving it from `open` does not fix it

```jsx
{/* still broken */}
<motion.div style={{ pointerEvents: isOpen ? 'auto' : 'none' }} …>
```

An exiting child is re-rendered with its **last** props, so the ternary is frozen
at `isOpen === true` and never re-evaluated. Only a node that stays mounted
observes the flip.

### The fix: one always-mounted wrapper, outside AnimatePresence

```jsx
<div className="absolute inset-0" style={{ pointerEvents: isOpen ? 'auto' : 'none' }}>
  <AnimatePresence>
    {isOpen && <motion.div exit={…} className="absolute inset-0">…</motion.div>}
  </AnimatePresence>
</div>
```

The inner dialog declares **no** pointer-events at all and inherits. A child with
an explicit `pointer-events: auto` still receives events even when its parent is
`none`, so the declaration has to be removed, not just overridden.

The exit animation still plays on a phone that is awake; a stuck child on one
that is not is inert. This is the same rule as the progress bars and the body
map: **the moment a property carries correctness rather than decoration, write
it — never animate it.**

Both fixed. **Other overlays still carry the old shape** — `Notifications`,
`CheckInSheet`, `ChatbotPopup`, `AuthChoiceSheet`, `GymSelectionSheet`,
`NotificationDetail`, `AchievementUnlockOverlay`, the trainer sheets. Anything
whose direct AnimatePresence child is a `motion` component with `exit` *and* a
`pointer-events-auto` class is a candidate; measure before assuming, because a
plain `<div>` as the direct child unmounts immediately and does not leak.


## The body map is an anatomy chart, not a person icon

Three versions. The first drew a dozen detached `<rect rx>` pills — symmetric to
a tenth of a pixel and reading as nothing at all, because disconnected capsules
never merge into a figure. The second joined them into one silhouette with four
blobs on it: chest, arms, waist, legs. It was still a grey clip-art person with
four grey areas over it, and on a member who had logged nothing, the whole card
was dead.

The current one draws **nine muscle groups across a front and a back view**,
built to eight head-heights with a real V-taper (104px shoulders, 62px waist).

### Why not 3D

A rigged model with individually selectable muscles is a 3–15 MB `.glb` against
a ~1 MB bundle, and workbox **hard-fails the build on any precache entry over
2 MB** — the limit that already excludes the gym photos. It would be a runtime
download on Philippine mobile data, on mid-range Android, inside a TWA, to
render nine circumference numbers that a flat chart shows more legibly at 375px.
Strong, Hevy and Fitbod all use flat anatomical SVG for the same reason. The
front/back toggle delivers the part of 3D that actually helps — seeing the other
side — for nothing.

### Mirror, don't hand-match

Every muscle is defined **once, for the left side**, and drawn twice: the second
copy under `transform="translate(240,0) scale(-1,1)"`. Symmetry becomes
structural instead of something you maintain by eye across two coordinate lists.

### Verify containment by point-sampling, not by looking

Screenshots time out in this harness, so the geometry is checked programmatically:
walk each muscle path with `getPointAtLength`, map it through its own transform,
and test it against the silhouette with `isPointInFill`.

**Two traps in that test, both hit on the first run:**

- `isPointInFill` operates in the element's **own** user space. A mirrored
  silhouette part needs the point mapped back through the inverse of its
  transform first — without that, every muscle on the right-hand side reads as
  floating outside the body and you go chasing geometry that was already correct.
- The first honest run then found real problems: quads 37% outside, shins 62%.
  The legs were simply too thin for the muscles drawn on them — which also
  looked spindly under 104px shoulders. Thickening the legs fixed the look and
  the containment in one change.

Final: front 0% outside, back 1% on the glutes — a sliver inside the stroke width.

### One reading lights the front and the back muscle

**A tape measure produces a circumference, and a circumference goes all the way
around.** One reading around the upper arm covers biceps *and* triceps; one
around the torso covers pectorals *and* lats. So the two views share a
measurement, the label changes with the view, and the detail panel names the
site. Storing a separate "triceps" number would be inventing a measurement
nobody can take — the same class of lie as a hardcoded 4.9 star rating.

---

## Nocturne — the member app, from 2026-09-17

The member app was rebuilt on the structure of the Claude Design **Nocturne** prototype
(`Nocturne mobile app scope/design_handoff_member_nocturne/`), **in Core Fitness colour**. The
prototype was near-monochrome; the gym's owner asked for the violet and amber back, so Nocturne
supplies type, spacing, radii and hairlines and Core Fitness supplies the colour. Plan:
[2026-09-16-nocturne-member-redesign](superpowers/plans/2026-09-16-nocturne-member-redesign.md).
Anything above this section that describes the member dock, bento grids, `NavTile`, Anton or the
floating chat head is **history** — the admin app is unchanged.

### Tokens (member `src/index.css`)

| Token | Value | Use |
|---|---|---|
| `--color-bg` | `#08080E` | page ground |
| `--color-surface` / `-raised` / `-high` | `#12121C` / `#161522` / `#1E1D2B` | filled panels, inputs, empty cells |
| `--color-primary` | `#7C3AED` | violet fills and edges — **3.5:1, never small text** |
| `--color-primary-300` | `#c4b5fd` | violet **text** (10.8:1) |
| `--color-secondary` | `#F59E0B` | amber — actions (9.3:1) |
| `--color-text-primary` / `-secondary` / `-muted` | `#e9e9ed` / `#b2b6ca` / `#9397ab` | muted is the darkest text allowed |
| `--color-hairline` / `--color-separator` | 16% / 8% white | edges, row dividers |
| `--bar-height` / `--dock-clear` | `66px` / `24px` | bar in flow; clear is breathing room only |
| `--radius-card` / `--radius-btn` / `--radius-pill` | `14px` / `8px` / `99px` | |

Inter 400/500/600/700 only. `.display` survives as Inter 500 sentence case so unrebuilt call sites
inherit the new heading. Helpers: `.eyebrow` (spaced capitals), `.rule` (fading rule), `.hair`
(solid row divider), `.screen-title`.

### Colour roles — enforced by variant name in `noc.tsx`

- **structure (violet)** — where you are, what you have: the selected tab, a chosen day, progress,
  "Active", a switch that is on, the current plan.
- **action (amber)** — what you can do next: Book, Renew, Save, Send, Check in, Start. Also errors
  and warnings, because a problem you can fix is the next thing to do.
- **muted / ghost** — a secondary way out ("Log out", "See payment history").

One amber `fill` slab per screen at most (Renew on an expired membership).

### The kit

`components/ui/noc.tsx`: `Eyebrow`, `SectionHead`, `LineRow`, `NocButton` (46px), `ProgressBar`
(**renders nothing without a fraction**), `StatusPill`, `TextTabs`, `Chip`, `InlineStat`, `Panel`
(`glow` for the one hero panel). `components/ui/page.tsx`: `Page`, `PageTitle` (text "← Back" row,
`fallback` route). `Field`/`TextInput`/`Select`: 46px, surface fill, amber `FieldError`.
`StepFlow`'s `ChoiceTile` for any pick-one list. `WeekMarks` draws a week identically on Today and
Attendance.

Rules the rebuild kept to:
- **A list is rows on the page, not a card per row.** Cards inside cards made every screen read busy.
- **A number needs a real denominator** — Attendance Rate (visits ÷ 30) and the 20-visit
  Consistency Score were removed; the count stays.
- **Copy reads the tables**, never the prototype: points from `point_rules`, cancel reasons from
  `cancellation_reasons`, gym name/address/hours from `gym_settings`, plans from `membership_plans`.
  Prototype claims that were false here: 20 points a visit, a two-hour cancel rule, extra tiers and
  guest passes, an "Email me" setting.
- **Name a thing for what it is.** The rule-based assistant is "Ask the assistant", never "coach".
- **Tap targets ≥ 44px**, including row delete buttons and the back row.

### Verifying

`scripts/nocturne-shots.js` (tab roots), `nocturne-pages.js` and `nocturne-rest.js` (every other
member screen) photograph a 393×852 phone into `shots/` and report, per screen, the gap between
`<main>` and the bar (**must be 0**) and the count of text nodes under 12px (**must be 0**). Their
fixtures must use real column names and a real `Content-Range` count; three apparent bugs in this
rebuild were fixture columns (`notification_prefs.cat_*`, `public_trainers.id`,
`workout_logs.completed_at`). `plan-gates.js`, `trainer-scenarios.js`, `rating-gate-check.js` and
`back-navigation-check.js` were updated for the new wording and shell and pass (plan-gates also checks the lock marks on Today);
`book-class-bento-check.js` and `membership-hub-check.js` tested the removed layouts and were deleted; git history keeps them.

### Motion (2026-09-17)

One vocabulary, defined once at the foot of `g-fitness-member/src/index.css`, all inside
`@media (prefers-reduced-motion: no-preference)` and transform/opacity only:

| Class | Where | What |
|---|---|---|
| `noc-screen` | Layout, keyed on the pathname | the screen fades in (220ms) |
| `noc-stack` | `<Page>` | its sections rise 10px and fade, 45ms apart, capped at the eighth |
| `noc-rows` | lists (Today agenda, Train days, coaches, bookings, activity, More sheet) | rows follow, 30ms apart |
| `noc-pop` | tab icon on becoming active, check-in icon on state change | overshoot 0.82 → 1.12 → 1 |
| `noc-mark` / `noc-underline` | tab-bar mark, `TextTabs` underline | scale transition, so selection moves |
| `noc-grow-x` / `noc-grow-y` | `ProgressBar` fill, trained `WeekMarks` | fill from the origin |
| `noc-sweep` | a glowing `Panel`'s top line | draws in |
| `noc-breathe` | the check-in block while there is a check-in to do | slow amber glow, stops once checked in |
| `noc-press` / `noc-press-soft` / `noc-row` | buttons, chips, tappable panels, rows | give under the finger |

**Why CSS and not framer for entrances:** framer's `initial={{ opacity: 0 }}` is driven by
requestAnimationFrame, which does not run on a non-compositing page, so the element stays invisible —
the shell's old page fade had exactly that shape. Sheets and modals keep their framer springs (they
are opened by a tap on a live page). `scripts/motion-check.js` proves every animated element ends
fully opaque, the bar responds, and reduced motion turns the layer off (11 checks). Screenshot
harnesses shoot with `animations: 'disabled'`.

## Admin, Design V2 (from 2026-11-22)

The owner's choices are in `design/admin-v2/DECISIONS.md`; the rules come from `design/lessons/LESSONS.md`.

- **Flat, no glow**: `src/v2.css` loads last (`main.tsx`). Surfaces are the theme's `*-solid` colours, 1px hairlines,
  no card shadow, 12px cards, 8px controls, 6px small controls. Only floating things (menus, dialogs) cast a shadow.
- **Shell B**: a 76px rail with a word under every icon (`Sidebar.tsx`, sections in `rail.ts`), a two-row header
  (gym name and tagline, search, alerts; then the section's pages as tabs), your account on your photo.
  The rail mark and the header's first row share one 26px centre line.
- **Colour roles**: the gym's colour marks where you are (rail marker, tab underline, selected) and state;
  amber is the one action per area (Record payment, Scan QR). Never a fixed violet.
- **Status** is a dot and a word (`Pill` in `rd.tsx`), never a tinted pill.
- **Figures** are one box split by hairlines with one hero number, never a row of identical cards.
- **Pages**: a page's own views are a quiet segmented control; the work column is on the left, a 300 to 320px
  rail of figures and tools on the right (the Attendance "desk console", `.a-v2` in `att.css`).

### Previous Gym plan photo sources

Retained source notes for the earlier photo version, superseded by Workout halftone art.
These photos are no longer displayed by Gym plan. Decorative stock photography, not photos of the signed-in gym. Files live in
`g-fitness-member/public/images/planner-photos/` as optimized 600 × 800 WebP crops.
Licensed under the [Unsplash License](https://unsplash.com/license).

- Schedule: [dumbbell rack photo](https://images.unsplash.com/photo-1576678927484-cc907957088c).
- Workouts: [Ambitious Studio / Rick Barrett](https://unsplash.com/photos/a-row-of-dumbs-sitting-next-to-each-other-edaNcXqtxIw).
- Reminder: [Raka Rachgo](https://unsplash.com/photos/person-wearing-running-shoes-Ce61h5obKHw).
- Weekly overview: [Redd Francisco](https://unsplash.com/photos/a-man-lifting-a-barbell-in-a-dark-gym-t9DxAo7VOCg).

### Planner artwork generation and touch cues

The four original transparent illustrations were generated with the built-in image tool;
`design/member-gym-plan-ink/PROMPTS.md` records the complete prompt set and packaging.
Keep the existing tile layout. Keep one arrow per tile and emphasize its existing outline; the whole tile remains
one button. Do not add Edit/View badges, extra arrows or extra action rows. Touching a
tile gives a visible inset border and ink feedback. Do not add extra action rows or rely
on hover to communicate that these are controls.

Weekly overview uses its own read-only check-in strip, not the shared WeekMarks design.
Show all seven weekday names and dates, with a filled lightning bolt for a recorded visit,
an outlined marker for a planned day, and a dash for rest. Today gets an outlined lightning bolt, a quiet border and underline. Keep a compact legend and accessible full-day status labels. Do not
change other screens' WeekMarks when refining this strip.
