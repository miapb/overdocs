import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router';
import { type Hit, loadIndex } from './search-index.ts';
import { isSearchShortcut, pickVariant, repoColor, useSite } from './site.ts';

function snippet(text: string, terms: string[]): string {
  const lower = text.toLowerCase();
  const at = Math.max(0, Math.min(...terms.map((t) => lower.indexOf(t)).filter((i) => i >= 0), text.length));
  const start = Math.max(0, at - 60);
  return (start > 0 ? '…' : '') + text.slice(start, start + 160) + (start + 160 < text.length ? '…' : '');
}

export function Search({ autoFocus = false }: { autoFocus?: boolean }) {
  const { site, lang } = useSite();
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();
  const [query, setQuery] = useState('');
  const [hits, setHits] = useState<Hit[]>([]);
  const [active, setActive] = useState(0);
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isSearchShortcut(e)) {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (!q) {
      setHits([]);
      return;
    }
    let cancelled = false;
    loadIndex().then((search) => {
      if (cancelled) return;
      // One hit per page: the reader's language when the page has it.
      const byRoute = new Map<string, Hit>();
      for (const hit of search.search(q) as Hit[]) {
        const seen = byRoute.get(hit.route);
        if (!seen || (hit.lang === lang && seen.lang !== lang)) byRoute.set(hit.route, hit);
      }
      setHits([...byRoute.values()].slice(0, 8));
      setActive(0);
      setFailed(false);
    }, () => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [query, lang]);

  // A hit can come from another language's text; the title is shown in the reader's language.
  const titleOf = (hit: Hit) => {
    const page = site.pages[hit.route];
    const source = site.sources.find((src) => src.slug === page?.source);
    return page && source ? pickVariant(page, lang, source.language)[1].title : hit.title;
  };

  const terms = useMemo(() => query.toLowerCase().split(/\s+/).filter(Boolean), [query]);

  const go = (hit: Hit) => {
    setOpen(false);
    setQuery('');
    inputRef.current?.blur();
    navigate(hit.route);
  };

  return (
    <div className="search" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setOpen(false)}>
      <input
        ref={inputRef}
        autoFocus={autoFocus}
        type="search"
        placeholder={site.sources.length > 1 ? `Search ${site.sources.length} repos` : 'Search'}
        aria-label="Search all docs"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open && hits.length > 0}
        aria-controls={listId}
        aria-activedescendant={open && hits[active] ? `${listId}-${active}` : undefined}
        value={query}
        onFocus={() => {
          setOpen(true);
          loadIndex().catch(() => undefined);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setActive((a) => Math.max(0, Math.min(a + 1, hits.length - 1)));
          else if (e.key === 'ArrowUp') setActive((a) => Math.max(a - 1, 0));
          else if (e.key === 'Enter' && hits[active]) go(hits[active]);
          else if (e.key === 'Escape') {
            setOpen(false);
            inputRef.current?.blur();
          } else return;
          e.preventDefault();
        }}
      />
      <svg className="search-icon" width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
        <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      {query ? (
        <button
          type="button"
          className="search-clear"
          aria-label="Clear search"
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
        >
          <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true">
            <path d="M3 3l6 6M9 3l-6 6" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
          </svg>
        </button>
      ) : (
        <kbd className="search-key" aria-hidden="true">
          {/Mac|iPhone|iPad/.test(navigator.userAgent) ? '⌘K' : 'Ctrl K'}
        </kbd>
      )}
      {open && query.trim() && hits.length === 0 && (
        <p className="search-results search-empty" role="status">
          {failed ? 'Search is not available' : `No pages match "${query.trim()}"`}
        </p>
      )}
      {open && hits.length > 0 && (
        <ul className="search-results" id={listId} role="listbox">
          {hits.map((hit, i) => (
            <li
              key={hit.route}
              id={`${listId}-${i}`}
              role="option"
              aria-selected={i === active}
              className={i === active ? 'active' : undefined}
              onMouseDown={(e) => e.preventDefault()}
              onMouseEnter={() => setActive(i)}
              onClick={() => go(hit)}
            >
              <span className="search-title">{titleOf(hit)}</span>
              <span className="search-source">
                <span className="dot" style={{ background: repoColor(site, hit.source) }} aria-hidden="true" />
                {site.sources.find((s) => s.slug === hit.source)?.label ?? hit.source}
              </span>
              <span className="search-snippet">{snippet(hit.text.startsWith(hit.title) ? hit.text.slice(hit.title.length).trimStart() : hit.text, terms)}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
