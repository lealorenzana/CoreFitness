// The order the Lab's full fill runs in (paths from scripts/). Used by scripts/sql/lab-full.mjs.
export const CHAIN = [
  'demo-data/lab-full/1-people.sql',
  'fresh-start/3-member-history.sql',
  'fresh-start/4-member-coaching.sql',
  'fresh-start/5-gym-life.sql',
  'demo-data/lab-populate.sql',
  'demo-data/lab-switch-members.sql',
  'demo-data/lab-defense.sql',
  'demo-data/lab-today.sql',
  'demo-data/lab-full/2-everything-else.sql',
];

// Gym tables that stay empty on purpose: platform bookkeeping, crash logs, or things only a real action makes.
export const ALLOWED_EMPTY = [
  // Logs and queues the system writes: crashes, AI errors, outgoing email, RAG vectors (need real embeddings).
  'client_errors', 'ai_coach_errors', 'email_outbox', 'knowledge_vectors',
  // The platform's side: load-test gyms, applications, billing the Lab (never billed), promo codes, paid themes,
  // PayMongo (real checkouts and keys), support access grants, platform log and ratings.
  'demo_gyms', 'gym_applications', 'gym_bills', 'gym_payments', 'gym_payment_claims', 'gym_discounts',
  'promo_redemptions', 'gym_theme_unlocks', 'paymongo_checkouts', 'payment_accounts', 'support_grants',
  'platform_events', 'platform_ratings',
  // Real files in Storage (the live Lab has its own photos and reels), and real agreements the owner gives.
  'gym_photos', 'progress_photos', 'gym_terms_acceptances',
  // Left for the owner to do: the set-up questions stay on the dashboard; a free trial plan the Lab does not sell.
  'gym_setup_answers', 'freemium_trials',
];
