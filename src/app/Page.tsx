import { type CSSProperties, type RefObject, useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router';
import { editUrl, encodePath, repoLink } from '../core/links.ts';
import { routeOf } from '../core/paths.ts';
import type { SiteSource } from '../core/types.ts';
import { Markdown } from './Markdown.tsx';
import { PageTerms } from './PageTerms.tsx';
import { Resizer } from './Resizer.tsx';
import { PanelIcon } from './Sidebar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { fetchMarkdown, languageName, pickVariant, releaseOfRoute, repoColor, routeFromPath, useChanges, useReleasePages, useSite } from './site.ts';

interface TocEntry {
  id: string;
  text: string;
  level: number;
}

const OUTLINE_COLLAPSED_KEY = 'overdocs.outline-collapsed';

interface OutlineProps {
  article: RefObject<HTMLElement | null>;
  ready: boolean;
  collapsed: boolean;
  onToggle: () => void;
}

// Its own component, so the active heading changing while scrolling does not re-render the whole page.
function Outline({ article, ready, collapsed, onToggle }: OutlineProps) {
  const [entries, setEntries] = useState<TocEntry[]>([]);
  const [active, setActive] = useState<string>();

  useEffect(() => {
    const el = article.current;
    if (!ready || !el) {
      setEntries([]);
      return;
    }
    const headings = [...el.querySelectorAll<HTMLElement>('h2[id], h3[id]')];
    setEntries(headings.map((h) => ({ id: h.id, text: h.textContent ?? '', level: h.tagName === 'H2' ? 2 : 3 })));
    setActive(headings[0]?.id);
    const observer = new IntersectionObserver(
      (items) => {
        const top = items.filter((i) => i.isIntersecting).sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (top) setActive(top.target.id);
      },
      { rootMargin: '0px 0px -70% 0px' },
    );
    for (const h of headings) observer.observe(h);
    return () => observer.disconnect();
  }, [article, ready]);

  if (entries.length < 2) return null;
  const label = collapsed ? 'Show outline' : 'Hide outline';
  return (
    <nav aria-label="On this page" className="outline">
      <div className="outline-head">
        {!collapsed && <p className="section-label">On this page</p>}
        <button type="button" className="rail-button" aria-label={label} title={label} aria-expanded={!collapsed} onClick={onToggle}>
          <PanelIcon side="right" />
        </button>
      </div>
      {!collapsed && (
        <ul className="toc">
          {entries.map((e) => (
            <li key={e.id} className={e.level === 3 ? 'toc-sub' : undefined}>
              <a href={`#${e.id}`} aria-current={active === e.id ? 'location' : undefined}>
                {e.text}
              </a>
            </li>
          ))}
        </ul>
      )}
    </nav>
  );
}

const COPY_ICON = (
  <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
    <rect x="5.25" y="5.25" width="8" height="8.5" rx="1.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
    <path d="M10.75 5.25V4a1.75 1.75 0 0 0-1.75-1.75H4A1.75 1.75 0 0 0 2.25 4v5.5A1.75 1.75 0 0 0 4 11.25h1.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
  </svg>
);

function CopyMarkdown({ markdown, iconOnly }: { markdown: string; iconOnly?: boolean }) {
  const [state, setState] = useState<'idle' | 'copied' | 'failed'>('idle');
  useEffect(() => {
    if (state === 'idle') return;
    const timer = window.setTimeout(() => setState('idle'), 1500);
    return () => window.clearTimeout(timer);
  }, [state]);
  // clipboard is undefined outside secure contexts; this turns that throw into a rejection.
  const copy = () =>
    Promise.resolve()
      .then(() => navigator.clipboard.writeText(markdown))
      .then(() => setState('copied'), () => setState('failed'));
  const label = state === 'copied' ? 'Copied' : state === 'failed' ? 'Could not copy' : 'Copy as Markdown';
  if (iconOnly) {
    return (
      <button type="button" className="rail-button" onClick={copy} aria-label={label} title={label}>
        {COPY_ICON}
      </button>
    );
  }
  return (
    <button type="button" className="button-quiet" onClick={copy} aria-live="polite">
      {COPY_ICON}
      {label}
    </button>
  );
}

const sameFileIn = (source: SiteSource, file: string) => source.files[file] ?? source.home ?? `/${source.slug}`;

function VersionPicker({ current, releases, shown, file }: { current: SiteSource; releases: SiteSource[]; shown: SiteSource; file: string }) {
  const navigate = useNavigate();
  const all = [current, ...releases];
  return (
    <select
      className="chip chip-button"
      aria-label="Version"
      value={shown.slug}
      onChange={(e) => {
        const target = all.find((s) => s.slug === e.target.value);
        if (target) navigate(sameFileIn(target, file));
      }}
    >
      {all.map((s) => (
        <option key={s.slug} value={s.slug}>
          {s.version ?? 'Current'}
        </option>
      ))}
    </select>
  );
}

function PageAge({ date, staleAfterDays }: { date: string; staleAfterDays: number }) {
  const { lang } = useSite();
  const when = new Date(date);
  const days = Math.floor((Date.now() - when.getTime()) / 86_400_000);
  const stale = days > staleAfterDays;
  const sameYear = when.getFullYear() === new Date().getFullYear();
  return (
    <span className={stale ? 'chip chip-stale' : 'chip'} title={`${when.toLocaleString(lang)}${stale ? `: not changed for over ${staleAfterDays} days` : ''}`}>
      Updated {when.toLocaleDateString(lang, { day: 'numeric', month: 'short', ...(!sameYear && { year: 'numeric' }) })}
    </span>
  );
}

type Load = { state: 'loading' } | { state: 'ready'; markdown: string } | { state: 'error'; message: string };

export function Page() {
  const { site, lang, mode } = useSite();
  const { changes } = useChanges();
  const { pathname, hash } = useLocation();
  const route = routeFromPath(pathname);
  const release = site.pages[route] ? undefined : releaseOfRoute(site, route);
  const releasePages = useReleasePages(release);
  const page = release ? releasePages.pages?.[route] : site.pages[route];
  const source = release ?? (page && site.sources.find((s) => s.slug === page.source));
  const picked = page && source ? pickVariant(page, lang, source.language) : undefined;
  const file = picked?.[1].file;
  const changed = changes && (changes.lastChanged[route] ?? changes.updated[route]);
  const plainInfo = mode === 'overview' && !release ? picked?.[1].plain : undefined;
  const [choice, setChoice] = useState<{ file?: string; plain: boolean }>();
  // A link to a section needs the full page, whose headings the plain version lacks.
  const plain = Boolean(plainInfo) && (choice && choice.file === file ? choice.plain : !hash);
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [rendered, setRendered] = useState(false);
  const onRendered = useCallback(() => setRendered(true), []);
  const articleRef = useRef<HTMLElement>(null);
  const [outlineCollapsed, setOutlineCollapsed] = useState(() => localStorage.getItem(OUTLINE_COLLAPSED_KEY) === 'true');

  useEffect(() => {
    localStorage.setItem(OUTLINE_COLLAPSED_KEY, String(outlineCollapsed));
    const root = document.documentElement;
    if (outlineCollapsed) root.dataset.outline = 'collapsed';
    else delete root.dataset.outline;
  }, [outlineCollapsed]);

  useEffect(() => {
    if (!source || !file) return;
    let cancelled = false;
    setLoad({ state: 'loading' });
    setRendered(false);
    fetchMarkdown(source.slug, file, plain).then(
      (markdown) => !cancelled && setLoad({ state: 'ready', markdown }),
      (e: unknown) => !cancelled && setLoad({ state: 'error', message: String(e) }),
    );
    return () => {
      cancelled = true;
    };
  }, [source, file, plain]);

  const title = picked?.[1].title;
  useEffect(() => {
    if (title) document.title = `${title} · ${site.title}`;
  }, [title, site.title]);

  useEffect(() => {
    if (!rendered) return;
    const id = decodeURIComponent(hash.slice(1));
    const target = id ? document.getElementById(id) : null;
    if (!target) {
      window.scrollTo(0, 0);
      return;
    }
    target.scrollIntoView();
    // Diagrams and images above the heading load later and push it down; follow it until the reader scrolls.
    const article = target.closest('article');
    const observer = new ResizeObserver(() => target.scrollIntoView());
    if (article) observer.observe(article);
    const stop = () => observer.disconnect();
    const timer = window.setTimeout(stop, 3000);
    const events = ['wheel', 'touchstart', 'keydown', 'mousedown'] as const;
    for (const e of events) window.addEventListener(e, stop, { once: true, passive: true });
    return () => {
      stop();
      window.clearTimeout(timer);
      for (const e of events) window.removeEventListener(e, stop);
    };
  }, [rendered, hash]);

  if (release && !releasePages.pages && !releasePages.failed) {
    return (
      <>
        <Toolbar />
        <article className="content">
          <p className="muted">Loading…</p>
        </article>
      </>
    );
  }

  if (!page || !source || !picked) {
    return (
      <>
        <Toolbar />
        <article className="content">
          <h1>Page not found</h1>
          <p>
            Nothing in the hub lives at <code>{route}</code>. <Link to="/">Back to the start page</Link>.
          </p>
        </article>
      </>
    );
  }

  const [shownLang, variant] = picked;
  const sourceUrl = repoLink(source, 'blob', encodePath(variant.file));
  const edit = release ? undefined : editUrl(source, variant.file);
  const current = release ? site.sources.find((s) => s.slug === release.versionOf) : source;
  const releases = site.versions?.filter((v) => v.versionOf === current?.slug) ?? [];
  const color = repoColor(site, current?.slug ?? source.slug);
  const folders = page.key.split('/').slice(0, -1).filter(Boolean);

  return (
    <>
      <Toolbar>
        {source.home && source.home !== route ? <Link to={source.home}>{source.label}</Link> : <span>{source.label}</span>}
        {folders.map((f, i) => {
          const to = routeOf(source.slug, folders.slice(0, i + 1).join('/'));
          return site.pages[to] ? (
            <Link key={to} to={to}>
              {f}
            </Link>
          ) : (
            <span key={to}>{f}</span>
          );
        })}
        {page.key !== '' && <span aria-current="page">{variant.title}</span>}
      </Toolbar>
      <div className="page">
        <article className="content" ref={articleRef}>
          <div className="chips">
            <span className="chip chip-repo" style={{ '--repo': color } as CSSProperties}>
              <span className="dot" aria-hidden="true" />
              {source.label}
            </span>
            {mode === 'developer' &&
              (sourceUrl ? (
                <a className="chip chip-mono" href={sourceUrl} target="_blank" rel="noreferrer">
                  {variant.file}
                </a>
              ) : (
                <span className="chip chip-mono">{variant.file}</span>
              ))}
            {changed && <PageAge date={changed} staleAfterDays={site.staleAfterDays} />}
            {page.owners && (
              <span className="chip" title="From the page's front matter or the repo's CODEOWNERS">
                Owner: {page.owners.join(', ')}
              </span>
            )}
            {current && releases.length > 0 && <VersionPicker current={current} releases={releases} shown={source} file={variant.file} />}
          </div>
          {(edit || (load.state === 'ready' && mode === 'developer')) && (
            <div className="page-actions-inline">
              {edit && (
                <a href={edit} target="_blank" rel="noreferrer" className="button-dark">
                  Edit this page <span aria-hidden="true">↗</span>
                </a>
              )}
              {load.state === 'ready' && mode === 'developer' && <CopyMarkdown markdown={load.markdown} />}
            </div>
          )}
          {release && current && (
            <p className="lang-note" role="note">
              These are the docs of release {release.version}.{' '}
              <Link to={sameFileIn(current, variant.file)}>Go to the current docs</Link>.
            </p>
          )}
          {shownLang !== lang && Object.keys(page.variants).length > 1 && (
            <p className="lang-note" role="note">
              This page is not available in {languageName(lang, lang)}. Showing {languageName(shownLang, lang)}.
            </p>
          )}
          {plainInfo && (
            <p className="plain-note" role="note">
              {plain
                ? `In plain words, written by ${plainInfo.model}${plainInfo.reviewed ? ' and checked by a person' : '; it can be wrong'}.${plainInfo.stale ? ' The page has changed since.' : ''} `
                : 'This is the full page. '}
              <button type="button" className="link-button" onClick={() => setChoice({ file, plain: !plain })}>
                {plain ? 'Show the full page' : 'Show it in plain words'}
              </button>
            </p>
          )}
          {load.state === 'loading' && <p className="muted">Loading…</p>}
          {load.state === 'error' && <p className="error">{load.message}</p>}
          {load.state === 'ready' && (
            <Markdown
              source={source}
              file={variant.file}
              markdown={plain ? `# ${title}\n\n${load.markdown}` : load.markdown}
              summary={variant.summary ?? variant.aiSummary?.text}
              summaryNote={
                !variant.summary && variant.aiSummary
                  ? `Written by ${variant.aiSummary.model} and ${variant.aiSummary.reviewed ? 'checked by a person' : 'can be wrong'}.${variant.aiSummary.stale ? ' The page has changed since.' : ''}`
                  : undefined
              }
              onRendered={onRendered}
            />
          )}
          {load.state === 'ready' && mode === 'overview' && !release && <PageTerms route={route} />}
        </article>
        {!outlineCollapsed && (
          <Resizer name="outline-width" label="Outline width" min={160} max={420} initial={208} direction={-1} className="outline-resizer" />
        )}
        <aside className="page-aside">
          <Outline
            article={articleRef}
            ready={rendered}
            collapsed={outlineCollapsed}
            onToggle={() => setOutlineCollapsed(!outlineCollapsed)}
          />
          <div className="page-actions">
            {edit &&
              (outlineCollapsed ? (
                <a href={edit} target="_blank" rel="noreferrer" className="rail-button edit-link" aria-label="Edit this page" title="Edit this page">
                  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
                    <path d="M10.5 2.5l3 3L6 13H3v-3z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
                  </svg>
                </a>
              ) : (
                <a href={edit} target="_blank" rel="noreferrer" className="button-dark edit-link">
                  Edit this page <span aria-hidden="true">↗</span>
                </a>
              ))}
            {load.state === 'ready' && mode === 'developer' && <CopyMarkdown markdown={load.markdown} iconOnly={outlineCollapsed} />}
          </div>
        </aside>
      </div>
    </>
  );
}
