# More search

More keeps the existing widgets and adds gym-colored linear gradients and subtle grain. Dark widgets use black and charcoal; photographs and reel covers stay visible. There are no decorative rings.

Search combines page shortcuts with accessible records in seven groups. People use their shared photo, with initials when no photo loads. Coaches open their existing public profile; other gym members show a preview with a link to the shared gym chat or coaching space. Records without a supported detail route show a readable preview and their parent page.

The index includes profile details, gym information, coaches, shared gym people, exercises, training resources, routines, workout sets, body readings, membership records, payments, bookings, attendance, notifications, gym chat, authorized coach conversations and spaces, classwork, events, equipment, shop content, rewards, reels and waiver content. Disabled gym modules are omitted. Free training resources remain searchable.

Matching ignores accents and punctuation, accepts common heading/name typos and swapped letters, requires every query word, and keeps numeric tokens distinct. Static pages appear immediately; records load progressively with four workers. Table sources paginate rather than stopping at the first page. Results disclose unavailable sources and offer retry.

Search only reads data already accessible to the signed-in member. It does not open conversations, mark messages read, synchronize rooms, or write records. Its index stays in component memory, clears on close/account change, and remounts when the gym changes. Closing cancels pending requests. Server authorization remains authoritative.

Coverage follows the existing read APIs: it does not extract text from image/video attachments or private records belonging to other members. Room/reel RPCs may limit their returned content; gym-chat pagination uses the server's timestamp cursor. More than 100 messages with an identical boundary timestamp cannot be exhaustively paginated by that API without a backend cursor change.

## Verification

Run `scripts/member-more-search-check.cjs` from the repository root with Playwright available (`PLAYWRIGHT_MODULE` can point to its installed module). The script starts Vite on 5191 and Chrome, intercepts all Supabase requests with mock records, and saves screenshots under `.tmp-shots`. No live gym data is used.

The 23 checks cover grouped people/content/page results, accent and typo matching, numeric tokens and AND matching, unsafe destinations, table pagination, source failure/recovery, keyboard focus and Escape, restored widgets, both color modes, three viewport widths, and runtime errors. Also run the member production build and ESLint on the four new TypeScript files.
