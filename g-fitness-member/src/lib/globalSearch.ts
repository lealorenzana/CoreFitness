import type { FeatureKey } from './gymApp';

export const SEARCH_GROUPS = [
  'Pages & shortcuts',
  'People',
  'Training & library',
  'Your records',
  'Messages & coaching',
  'Gym news',
  'Shop & equipment',
] as const;
export type SearchGroup = (typeof SEARCH_GROUPS)[number];
export interface SearchPerson {
  id: string;
  name: string;
  photo: string | null;
  role: string;
  own?: boolean;
}
export interface SearchEntry {
  id: string;
  group: SearchGroup;
  title: string;
  subtitle: string;
  path: string;
  text?: string;
  image?: string | null;
  person?: SearchPerson;
  relatedPeople?: string[];
  direct?: boolean;
  module?: FeatureKey;
}
export interface IndexedSearchEntry extends SearchEntry {
  normalized: string;
  words: string[];
  heading: string;
}

export function normalizeSearch(value: string): string {
  return value
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/(\d)([a-z])/g, '$1 $2')
    .replace(/([a-z])(\d)/g, '$1 $2')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}
export function indexSearchEntry(entry: SearchEntry): IndexedSearchEntry {
  const heading = normalizeSearch(`${entry.title} ${entry.subtitle}`);
  return {
    ...entry,
    heading,
    normalized: normalizeSearch(`${entry.title} ${entry.subtitle} ${entry.text ?? ''}`),
    words: [...new Set(heading.split(' ').filter(Boolean))],
  };
}

/** Bounded edit distance, including adjacent swapped letters, for names and headings. */
function closeWord(a: string, b: string): boolean {
  const limit = a.length >= 7 ? 2 : 1;
  if (a.length < 4 || Math.abs(a.length - b.length) > limit) return false;
  const matrix = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 0; j <= b.length; j++) matrix[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    let minimum = i;
    for (let j = 1; j <= b.length; j++) {
      let cost = Math.min(
        matrix[i - 1][j] + 1,
        matrix[i][j - 1] + 1,
        matrix[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        cost = Math.min(cost, matrix[i - 2][j - 2] + 1);
      matrix[i][j] = cost;
      minimum = Math.min(minimum, cost);
    }
    if (minimum > limit) return false;
  }
  return matrix[a.length][b.length] <= limit;
}

/** Every query word must match. Exact headings win; typo matching never scans huge message bodies. */
export function rankSearch(
  entries: IndexedSearchEntry[],
  raw: string,
): (IndexedSearchEntry & { score: number })[] {
  const query = normalizeSearch(raw).slice(0, 160);
  if (!query) return [];
  const tokens = [...new Set(query.split(' '))].slice(0, 12);
  const people = new Map(
    entries.filter((e) => e.person).map((e) => [e.person!.id, normalizeSearch(e.person!.name)]),
  );
  return entries
    .flatMap((entry) => {
      const related = (entry.relatedPeople ?? [])
        .map((id) => (people.has(id) ? `coach trainer ${people.get(id)}` : ''))
        .join(' ');
      const searchable = `${entry.normalized} ${related}`;
      let score =
        entry.heading === query
          ? 120
          : entry.heading.startsWith(query)
            ? 85
            : entry.heading.includes(query)
              ? 65
              : 0;
      for (const token of tokens) {
        if (/^\d+$/.test(token) && !` ${searchable} `.includes(` ${token} `)) return [];
        if (entry.heading.split(' ').includes(token)) score += 20;
        else if (entry.heading.includes(token)) score += 12;
        else if (searchable.includes(token)) score += 6;
        else if (entry.words.some((word) => closeWord(token, word))) score += 2;
        else return [];
      }
      return [{ ...entry, score }];
    })
    .sort((a, b) => b.score - a.score || a.title.localeCompare(b.title) || a.id.localeCompare(b.id));
}

/** Search never follows an arbitrary notification URL or an admin/trainer route. */
export function safeSearchPath(value: unknown, fallback = '/member/notifications'): string {
  if (
    typeof value !== 'string' ||
    value.includes('\\') ||
    [...value].some((char) => char.charCodeAt(0) < 32) ||
    value.startsWith('//')
  )
    return fallback;
  const base = value.split(/[?#]/)[0];
  if (['/onboarding', '/choose-gym', '/terms', '/privacy'].includes(base)) return value;
  const route = base.replace(/^\/member\//, '');
  if (!base.startsWith('/member/')) return fallback;
  const staticRoutes =
    /^(home|more|chatbot|events|equipment|sessions|renew-membership|trainers|coaching-history|coaching-packages|book-class|week|meal-plan|slots|book-session|workouts(?:\/today)?|programs|progress-photos|coach-notes|shop|rooms|messages|plan|track(?:\/log)?|rewards(?:\/requests)?|challenges(?:\/completed)?|records(?:\/all)?|refer(?:\/invited)?|reels|from-your-gym|gym-chat|activity|workout-history|progress(?:\/readings)?|body|achievements|notifications|gym-plan|profile(?:\/edit)?|settings|help|change-password|change-email|username|payments|renew|membership|pause-or-cancel|transfer|waiver|visits|attendance-history)$/;
  const dynamicRoutes =
    /^(?:trainer|chat|program|rooms|messages)\/[a-zA-Z0-9_-]+(?:\/evaluations)?$|^track\/(?:routine\/[a-zA-Z0-9_-]+(?:\/view)?|session\/[a-zA-Z0-9_-]+)$/;
  return staticRoutes.test(route) || dynamicRoutes.test(route) ? value : fallback;
}
