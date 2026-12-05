import {
  startTransition,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  ArrowLeft,
  ArrowUpRight,
  ArrowClockwise,
  Barbell,
  ChatsCircle,
  FileText,
  MagnifyingGlass,
  Megaphone,
  SquaresFour,
  Storefront,
  X,
} from '@phosphor-icons/react';
import Avatar from '../ui/Avatar';
import { useT } from '../../lib/i18n';
import { supabase } from '../../lib/supabaseClient';
import { moduleOn, type GymApp } from '../../lib/gymApp';
import {
  SEARCH_GROUPS,
  indexSearchEntry,
  normalizeSearch,
  rankSearch,
  type IndexedSearchEntry,
  type SearchGroup,
} from '../../lib/globalSearch';
import { searchPages } from '../../data/globalSearchPages';
import { loadGlobalSearch, type SearchBatch } from '../../services/globalSearchService';
import './more-search.css';
import './more-gradients.css';

const icons = {
  'Pages & shortcuts': SquaresFour,
  People: SquaresFour,
  'Training & library': Barbell,
  'Your records': FileText,
  'Messages & coaching': ChatsCircle,
  'Gym news': Megaphone,
  'Shop & equipment': Storefront,
};
const ROLES: Record<string, string> = {
  admin: 'Gym owner',
  staff: 'Gym staff',
  trainer: 'Coach',
  member: 'Gym member',
};
const roleLabel = (role: string) => ROLES[role] ?? role;
function snippet(entry: IndexedSearchEntry, query: string): string {
  const value = (entry.text ?? '').replace(/\s+/g, ' ').trim();
  const tokens = normalizeSearch(query)
    .split(' ')
    .filter((t) => t.length > 2);
  const normalized = normalizeSearch(value);
  const hit =
    tokens
      .map((t) => normalized.indexOf(t))
      .filter((n) => n >= 0)
      .sort((a, b) => a - b)[0] ?? 0;
  // The preview remains plain text. No database HTML is ever rendered.
  return `${hit > 35 ? '…' : ''}${value.slice(Math.max(0, hit - 35), Math.max(0, hit - 35) + 145)}${value.length > hit + 110 ? '…' : ''}`;
}

/** Mounted only while More is open: nothing is kept in browser storage or shared with another sign-in. */
export default function GlobalMoreSearch({
  gymApp,
  onGo,
  children,
  heading,
  onBack,
}: {
  gymApp: GymApp | null;
  onGo: (path: string) => void;
  children: ReactNode;
  heading?: string;
  onBack?: () => void;
}) {
  const t = useT();
  const [query, setQuery] = useState('');
  const deferred = useDeferredValue(query);
  const [entries, setEntries] = useState<IndexedSearchEntry[]>([]);
  const [sources, setSources] = useState<Record<string, Pick<SearchBatch, 'label' | 'done' | 'error'>>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [generation, setGeneration] = useState(0);
  const [filter, setFilter] = useState<SearchGroup | 'All'>('All');
  const [expanded, setExpanded] = useState<Record<string, number>>({});
  const [preview, setPreview] = useState<IndexedSearchEntry | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const account = useRef<string | null>(null);
  const key = gymApp?.gymId ?? '';
  const active = normalizeSearch(query).length >= 2;
  const pages = useMemo(() => searchPages(gymApp, t), [gymApp, t]);

  useEffect(() => {
    if (preview) previewHeading.current?.focus({ preventScroll: true });
  }, [preview]);
  useEffect(() => {
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      const next = session?.user.id ?? null;
      if (account.current !== null && account.current !== next) {
        setQuery('');
        setEntries([]);
        setSources({});
        setPreview(null);
        setGeneration((v) => v + 1);
      }
      account.current = next;
    });
    return () => subscription.unsubscribe();
  }, []);
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    let alive = true;
    const indexed = new Map<string, IndexedSearchEntry>();
    const timer = window.setTimeout(() => {
      setEntries([]);
      setSources({});
      setLoading(true);
      setError(null);
      void loadGlobalSearch(gymApp, controller.signal, (batch) => {
        if (!alive) return;
        for (const entry of batch.entries) {
          const previous = indexed.get(entry.id);
          if (previous?.person && entry.person) {
            const preferred =
              previous.person.own || previous.person.role === 'Coach' || (previous.direct && !entry.direct)
                ? previous
                : entry;
            indexed.set(
              entry.id,
              indexSearchEntry({
                ...preferred,
                text: `${previous.text ?? ''}\n${entry.text ?? ''}`,
                person: {
                  ...preferred.person!,
                  photo: preferred.person!.photo ?? previous.person.photo ?? entry.person.photo,
                },
              }),
            );
          } else indexed.set(entry.id, indexSearchEntry(entry));
        }
        startTransition(() => {
          setEntries([...indexed.values()]);
          setSources((prev) => ({
            ...prev,
            [batch.source]: { label: batch.label, done: batch.done, error: batch.error },
          }));
        });
      })
        .catch((err) => {
          if (alive) setError(err instanceof Error ? err.message : 'Your records could not be searched.');
        })
        .finally(() => {
          if (alive) setLoading(false);
        });
    }, 220);
    return () => {
      alive = false;
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [active, key, generation, gymApp]);
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        input.current?.focus();
        input.current?.select();
      }
    };
    window.addEventListener('keydown', keydown);
    return () => window.removeEventListener('keydown', keydown);
  }, []);

  const results = useMemo(
    () =>
      rankSearch(
        [...pages, ...(active ? entries.filter((entry) => moduleOn(gymApp, entry.module)) : [])],
        deferred,
      ),
    [pages, entries, deferred, active, gymApp],
  );
  const groups = SEARCH_GROUPS.map((group) => ({
    group,
    items: results.filter((r) => r.group === group),
  })).filter((g) => g.items.length > 0);
  const failures = Object.values(sources).filter((s) => s.error);
  const finished = Object.values(sources).filter((s) => s.done).length;
  const total = Object.keys(sources).length;
  const searching = query !== deferred || (active && (loading || (total === 0 && !error)));
  const change = (value: string) => {
    setQuery(value);
    setFilter('All');
    setExpanded({});
    setPreview(null);
    if (normalizeSearch(value).length < 2) {
      setEntries([]);
      setSources({});
      setLoading(false);
      setError(null);
    }
  };
  const openEntry = (entry: IndexedSearchEntry) => {
    if (entry.direct) {
      onGo(entry.path);
      return;
    }
    setPreview(entry);
    list.current?.scrollTo({ top: 0 });
    if (heading) document.querySelector('main')?.scrollTo({ top: 0 });
  };
  const keyboardResults = (event: React.KeyboardEvent) => {
    if (event.key === 'Escape' && preview) {
      event.preventDefault();
      event.stopPropagation();
      setPreview(null);
      input.current?.focus();
      return;
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
    const buttons = Array.from(
      list.current?.querySelectorAll<HTMLButtonElement>('[data-search-result]') ?? [],
    );
    if (!buttons.length) return;
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement);
    const target =
      event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? buttons.length - 1
          : event.key === 'ArrowDown'
            ? Math.min(buttons.length - 1, current + 1)
            : current <= 0
              ? -1
              : current - 1;
    event.preventDefault();
    if (target < 0) input.current?.focus();
    else buttons[target]?.focus();
  };

  return (
    <div className="gs-shell">
      <div className="gs-header">
        {heading && <h1 className="screen-title">{heading}</h1>}
        <form
          className="gs-form"
          role="search"
          aria-label="Search the member app"
          onSubmit={(e) => {
            e.preventDefault();
            list.current?.querySelector<HTMLButtonElement>('[data-search-result]')?.focus();
          }}
        >
          <MagnifyingGlass size={18} aria-hidden />
          <input
            ref={input}
            type="search"
            value={query}
            maxLength={160}
            onChange={(e) => change(e.target.value)}
            placeholder={t(heading ? 'Search app…' : 'Search pages, people, records…')}
            aria-label="Search the whole app"
            autoComplete="off"
            autoCapitalize="none"
            spellCheck={false}
            onKeyDown={(e) => {
              if (e.key === 'Escape' && query) {
                e.preventDefault();
                e.stopPropagation();
                change('');
                return;
              }
              if (e.key === 'ArrowDown') {
                e.preventDefault();
                list.current?.querySelector<HTMLButtonElement>('[data-search-result]')?.focus();
              }
            }}
          />
          {query && (
            <button
              type="button"
              className="gs-clear"
              aria-label="Clear search"
              onClick={() => {
                change('');
                input.current?.focus();
              }}
            >
              <X size={16} aria-hidden />
            </button>
          )}
        </form>
        {onBack && (
          <button type="button" className="gs-page-back" aria-label={t('Back')} onClick={onBack}>
            <X size={17} aria-hidden />
          </button>
        )}
      </div>
      {!query.trim() ? (
        children
      ) : (
        <div ref={list} className="gs-results" onKeyDown={keyboardResults}>
          {preview ? (
            <section className="gs-preview" aria-labelledby="gs-preview-title">
              <button
                type="button"
                className="gs-back"
                onClick={() => {
                  setPreview(null);
                  input.current?.focus();
                }}
              >
                <ArrowLeft size={16} aria-hidden />
                Back to results
              </button>
              {preview.person ? (
                <div className="gs-person-preview">
                  <Avatar name={preview.person.name} photoUrl={preview.person.photo} size={64} zoom={false} />
                  <p>{roleLabel(preview.person.role)}</p>
                  <h3 id="gs-preview-title" ref={previewHeading} tabIndex={-1}>
                    {preview.title}
                  </h3>
                  <p>Shared profile information from your gym.</p>
                </div>
              ) : (
                <>
                  <small className="gs-category">{preview.group}</small>
                  <h3 id="gs-preview-title" ref={previewHeading} tabIndex={-1}>
                    {preview.title}
                  </h3>
                  <p className="gs-preview-meta">{preview.subtitle}</p>
                  <p className="gs-preview-text">{preview.text || preview.subtitle}</p>
                </>
              )}
              <button type="button" className="gs-open" onClick={() => onGo(preview.path)}>
                {preview.person
                  ? preview.path.startsWith('/member/rooms/')
                    ? 'Open coaching space'
                    : 'Open gym chat'
                  : 'Open page'}
                <ArrowUpRight size={16} aria-hidden />
              </button>
            </section>
          ) : (
            <>
              <div className="gs-status">
                <p role="status" aria-live="polite">
                  {results.length} {results.length === 1 ? 'result' : 'results'}
                  {searching ? ' · Searching…' : ''}
                </p>
                <button
                  type="button"
                  aria-label="Refresh search records"
                  onClick={() => setGeneration((v) => v + 1)}
                  disabled={!active || loading}
                >
                  <ArrowClockwise size={16} aria-hidden />
                </button>
              </div>
              {active && total > 0 && loading && (
                <p className="gs-progress">
                  Searching accessible records · {finished} of {total} sources checked
                </p>
              )}
              {!active && (
                <p className="gs-progress">Type at least 2 characters to search people and records.</p>
              )}
              {groups.length > 0 && (
                <div className="gs-filters" role="group" aria-label="Filter search results">
                  {(['All', ...groups.map((g) => g.group)] as const).map((group) => (
                    <button
                      type="button"
                      key={group}
                      aria-pressed={filter === group}
                      onClick={() => setFilter(group)}
                    >
                      {group === 'All' ? 'All results' : group}
                    </button>
                  ))}
                </div>
              )}
              {(error || failures.length > 0) && (
                <div className="gs-errors" role="status">
                  <p>
                    {error ??
                      `Some sources could not be searched: ${failures.map((s) => s.label).join(', ')}.`}
                  </p>
                  <button type="button" onClick={() => setGeneration((v) => v + 1)}>
                    Retry search
                  </button>
                </div>
              )}
              {results.length === 0 && (
                <div className="gs-empty">
                  <MagnifyingGlass size={28} aria-hidden />
                  <h3>{searching ? 'Looking through your app…' : 'No matching results'}</h3>
                  <p>
                    {searching
                      ? 'Page shortcuts appear immediately. People and records are added as they load.'
                      : 'Try a name, page, exercise, date, receipt or a shorter phrase.'}
                  </p>
                </div>
              )}
              {groups
                .filter((g) => filter === 'All' || g.group === filter)
                .map(({ group, items }) => {
                  const Icon = icons[group];
                  const count = expanded[group] ?? 5;
                  return (
                    <section className="gs-group" key={group} aria-label={group}>
                      <h3>
                        {group}
                        <span>{items.length}</span>
                      </h3>
                      <div className="gs-list">
                        {items.slice(0, count).map((entry) => (
                          <button
                            type="button"
                            data-search-result
                            key={entry.id}
                            className="gs-result"
                            onClick={() => openEntry(entry)}
                          >
                            {entry.person ? (
                              <Avatar
                                name={entry.person.name}
                                photoUrl={entry.person.photo}
                                size={40}
                                zoom={false}
                              />
                            ) : entry.image ? (
                              <Avatar name={entry.title} photoUrl={entry.image} size={40} zoom={false} />
                            ) : (
                              <span className="gs-result-icon">
                                <Icon size={20} aria-hidden />
                              </span>
                            )}
                            <span className="gs-result-copy">
                              <strong>{entry.title}</strong>
                              <small>{entry.subtitle}</small>
                              {entry.group !== 'Pages & shortcuts' && !entry.person && entry.text && (
                                <span>{snippet(entry, deferred)}</span>
                              )}
                            </span>
                            <ArrowUpRight size={14} aria-hidden className="gs-result-arrow" />
                          </button>
                        ))}
                      </div>
                      {items.length > count && (
                        <button
                          type="button"
                          className="gs-more"
                          onClick={() => setExpanded((v) => ({ ...v, [group]: count + 20 }))}
                        >
                          Show {Math.min(20, items.length - count)} more in {group.toLowerCase()}
                        </button>
                      )}
                    </section>
                  );
                })}
              {results.length > 0 && !searching && (
                <p className="gs-footnote">
                  Results are limited to the pages and records available to your account at this gym.
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
