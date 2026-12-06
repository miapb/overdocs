import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router';
import type { NavNode, SiteData, SiteProject, SiteSource } from '../core/types.ts';
import { RepoAvatar } from './Avatar.tsx';
import { Search } from './Search.tsx';
import { Resizer } from './Resizer.tsx';
import {
  CHANGES_ROUTE,
  GLOSSARY_ROUTE,
  GAPS_ROUTE,
  PREFERENCES_ROUTE,
  plural,
  aboutRoute,
  countPages,
  hasFacts,
  isSearchShortcut,
  navTitle,
  projectRoute,
  routeFromPath,
  sourceOfRoute,
  useFacts,
  useSite,
} from './site.ts';

function containsRoute(node: NavNode, route: string): boolean {
  return node.route === route || node.children.some((c) => containsRoute(c, route));
}

function Chevron({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden="true" className={open ? 'chevron open' : 'chevron'}>
      <path d="M4.5 3l3 3-3 3" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="6.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="M8 4.5V8l2.5 1.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function GapIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M4 2.75h5.5L12 5.25v8H4z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" strokeDasharray="2.5 1.5" />
    </svg>
  );
}

function BookIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M3 2.75h7.5a2 2 0 0 1 2 2v8.5H5a2 2 0 0 1-2-2z" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M3 11.25a2 2 0 0 1 2-2h7.5M6 5.5h4" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  );
}

function GearIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <circle cx="8" cy="8" r="2.2" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path
        d="M8 1.5v2M8 12.5v2M1.5 8h2M12.5 8h2M3.4 3.4l1.4 1.4M11.2 11.2l1.4 1.4M3.4 12.6l1.4-1.4M11.2 4.8l1.4-1.4"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SlidersIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
      <path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <circle cx="10" cy="4.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="6" cy="11.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

// The same links in the open sidebar and in the folded rail, where only the icon shows.
function hubLinks(site: SiteData) {
  return [
    { to: CHANGES_ROUTE, label: 'What changed', icon: <ClockIcon /> },
    ...(site.glossaryTerms ? [{ to: GLOSSARY_ROUTE, label: 'Glossary', icon: <BookIcon /> }] : []),
    ...(site.gapRepos ? [{ to: GAPS_ROUTE, label: 'Doc gaps', icon: <GapIcon /> }] : []),
  ];
}

function ToolLinks({ rail }: { rail?: boolean }) {
  const { site } = useSite();
  const toReview = site.generated?.toReview ?? 0;
  const links = [
    ...(site.ask ? [{ to: PREFERENCES_ROUTE, label: 'Settings', icon: <SlidersIcon />, count: 0 }] : []),
    // Only the dev server can change the hub.
    ...(import.meta.env.DEV ? [{ to: '/_settings', label: 'Edit hub', icon: <GearIcon />, count: toReview }] : []),
  ];
  if (links.length === 0) return null;
  return (
    <div className={rail ? 'rail-tools' : 'sidebar-tools'}>
      {links.map((l) => (
        <NavLink
          key={l.to}
          to={l.to}
          className={rail ? 'rail-button' : 'sidebar-tool'}
          aria-label={rail ? l.label : undefined}
          title={rail ? l.label : undefined}
        >
          {l.icon}
          {!rail && l.label}
          {!rail && l.count > 0 && (
            <span className="tool-count" title={`${plural(l.count, 'AI-written text')} to check`}>
              {l.count}
            </span>
          )}
        </NavLink>
      ))}
    </div>
  );
}

function NavItem({ node, source }: { node: NavNode; source: SiteSource }) {
  const { lang } = useSite();
  const { pathname } = useLocation();
  const route = routeFromPath(pathname);
  const hasChildren = node.children.length > 0;
  const [open, setOpen] = useState<boolean | undefined>(undefined);
  const expanded = open ?? containsRoute(node, route);
  const title = navTitle(node, lang, source.language);

  return (
    <li>
      <div className="nav-row">
        {node.route ? (
          <NavLink to={node.route} end className="nav-link">
            {title}
          </NavLink>
        ) : (
          <button type="button" className="nav-folder" aria-expanded={expanded} onClick={() => setOpen(!expanded)}>
            {title}
          </button>
        )}
        {hasChildren && node.route && (
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={expanded}
            aria-label={`Pages under ${title}`}
            onClick={() => setOpen(!expanded)}
          >
            <Chevron open={expanded} />
          </button>
        )}
      </div>
      {hasChildren && expanded && (
        <ul className="nav-tree">
          {node.children.map((c, i) => (
            <NavItem key={c.route ?? `${i}-${navTitle(c, lang, source.language)}`} node={c} source={source} />
          ))}
        </ul>
      )}
    </li>
  );
}

function RepoGroup({ source, pages }: { source: SiteSource; pages: number }) {
  const { site, lang } = useSite();
  const { pathname } = useLocation();
  const route = routeFromPath(pathname);
  const current = sourceOfRoute(site, route) === source.slug;
  const { facts } = useFacts();
  const about = hasFacts(facts?.repos[source.slug]);
  const [open, setOpen] = useState<boolean | undefined>(undefined);
  const expanded = open ?? current;
  const to = source.home ?? source.nav[0]?.route ?? (about ? aboutRoute(source.slug) : undefined);
  const listId = useId();

  const head = (
    <>
      <RepoAvatar slug={source.slug} />
      <span className="repo-text">
        <span className="repo-name">{source.label}</span>
        <span className="repo-meta">
          {source.branch} · {pages} {pages === 1 ? 'page' : 'pages'}
        </span>
      </span>
    </>
  );

  return (
    <li className={current ? 'repo current' : 'repo'}>
      <div className="repo-row">
        {to ? (
          <Link to={to} className="repo-head" aria-current={current ? 'true' : undefined} onClick={() => setOpen(true)}>
            {head}
          </Link>
        ) : (
          <span className="repo-head">{head}</span>
        )}
        {(source.nav.length > 0 || about) && (
          <button
            type="button"
            className="nav-toggle"
            aria-expanded={expanded}
            aria-controls={listId}
            aria-label={`Pages in ${source.label}`}
            onClick={() => setOpen(!expanded)}
          >
            <Chevron open={expanded} />
          </button>
        )}
      </div>
      {expanded && (source.nav.length > 0 || about) && (
        <ul className="nav-tree" id={listId}>
          {source.home && (
            <li>
              <div className="nav-row">
                <NavLink to={source.home} end className="nav-link">
                  Start page
                </NavLink>
              </div>
            </li>
          )}
          {source.nav.map((n, i) => (
            <NavItem key={n.route ?? `${i}-${navTitle(n, lang, source.language)}`} node={n} source={source} />
          ))}
          {about && (
            <li>
              <div className="nav-row">
                <NavLink to={aboutRoute(source.slug)} end className="nav-link">
                  About this repo
                </NavLink>
              </div>
            </li>
          )}
        </ul>
      )}
    </li>
  );
}

// Repos under their projects, then the ones in no project. A repo in two projects shows in both.
function sidebarGroups(site: SiteData): { key: string; project?: SiteProject; sources: SiteSource[] }[] {
  const bySlug = new Map(site.sources.map((s) => [s.slug, s]));
  const grouped = new Set(site.projects.flatMap((p) => p.sources));
  const groups = site.projects
    .map((project) => ({
      key: project.slug,
      project,
      sources: project.sources.flatMap((s) => bySlug.get(s) ?? []),
    }))
    .filter((g) => g.sources.length > 0);
  const rest = site.sources.filter((s) => !grouped.has(s.slug));
  return rest.length > 0 ? [...groups, { key: '', sources: rest }] : groups;
}

const COLLAPSED_KEY = 'overdocs.sidebar-collapsed';

const BRAND_MARK = (
  <span className="brand-mark" aria-hidden="true">
    <svg width="16" height="16" viewBox="0 0 16 16">
      <rect x="2" y="2" width="5" height="12" rx="1.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9" y="2" width="5" height="12" rx="1.5" fill="currentColor" />
    </svg>
  </span>
);

export function PanelIcon({ side = 'left' }: { side?: 'left' | 'right' }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
      <rect x="1.75" y="2.75" width="12.5" height="10.5" rx="2.5" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d={side === 'left' ? 'M6 3v10' : 'M10 3v10'} stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

function Rail({ onExpand }: { onExpand: (search?: boolean) => void }) {
  const { site } = useSite();
  const { pathname } = useLocation();
  const currentSource = sourceOfRoute(site, routeFromPath(pathname));

  return (
    <aside className="sidebar rail">
      <Link to="/" className="brand" aria-label={site.title} title={site.title}>
        {BRAND_MARK}
      </Link>
      <button type="button" className="rail-button" aria-label="Expand sidebar" title="Expand sidebar" onClick={() => onExpand()}>
        <PanelIcon />
      </button>
      <button type="button" className="rail-button" aria-label="Search" title="Search" onClick={() => onExpand(true)}>
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
          <circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path d="M11 11l3.5 3.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
      </button>
      <nav aria-label="Across all repos" className="rail-links">
        {hubLinks(site).map((l) => (
          <NavLink key={l.to} to={l.to} className="rail-button" aria-label={l.label} title={l.label}>
            {l.icon}
          </NavLink>
        ))}
      </nav>
      <nav aria-label="Repositories" className="repos">
        <ul>
          {site.sources.map((source) => {
            const to = source.home ?? source.nav[0]?.route;
            const current = source.slug === currentSource;
            const avatar = <RepoAvatar slug={source.slug} />;
            return (
              <li key={source.slug}>
                {to ? (
                  <Link
                    to={to}
                    className={current ? 'rail-repo current' : 'rail-repo'}
                    aria-label={source.label}
                    aria-current={current ? 'true' : undefined}
                    title={source.label}
                  >
                    {avatar}
                  </Link>
                ) : (
                  <span className="rail-repo" title={source.label}>
                    {avatar}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </nav>
      <ToolLinks rail />
    </aside>
  );
}

export function Sidebar() {
  const { site } = useSite();
  const groups = useMemo(() => sidebarGroups(site), [site]);
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem(COLLAPSED_KEY) === 'true');
  const [focusSearch, setFocusSearch] = useState(false);
  const shown = useRef(collapsed);

  useEffect(() => {
    localStorage.setItem(COLLAPSED_KEY, String(collapsed));
    const root = document.documentElement;
    if (collapsed) root.dataset.sidebar = 'collapsed';
    else delete root.dataset.sidebar;
    if (shown.current === collapsed) return;
    shown.current = collapsed;
    // Only a toggle animates, so dragging the width stays direct.
    root.dataset.sidebarMotion = collapsed ? 'close' : 'open';
    const done = setTimeout(() => delete root.dataset.sidebarMotion, 300);
    return () => clearTimeout(done);
  }, [collapsed]);

  // The search shortcuts still work while the sidebar is folded.
  useEffect(() => {
    if (!collapsed) return;
    const onKey = (e: KeyboardEvent) => {
      if (isSearchShortcut(e)) {
        e.preventDefault();
        setFocusSearch(true);
        setCollapsed(false);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [collapsed]);

  if (collapsed) {
    return (
      <Rail
        onExpand={(search) => {
          setFocusSearch(Boolean(search));
          setCollapsed(false);
        }}
      />
    );
  }

  return (
    <aside className="sidebar">
      <div className="brand-row">
        <Link to="/" className="brand">
          {BRAND_MARK}
          {site.title}
        </Link>
        <button
          type="button"
          className="rail-button"
          aria-label="Collapse sidebar"
          title="Collapse sidebar"
          onClick={() => setCollapsed(true)}
        >
          <PanelIcon />
        </button>
      </div>
      <Search autoFocus={focusSearch} />
      <nav aria-label="Across all repos" className="hub-links">
        {hubLinks(site).map((l) => (
          <NavLink key={l.to} to={l.to} className="hub-link">
            {l.icon}
            {l.label}
          </NavLink>
        ))}
      </nav>
      <nav aria-label="Repositories" className="repos">
        {groups.map((g) => (
          <div key={g.key} className="repo-section">
            {g.project ? (
              <div className="section-head">
                <p className="section-label">{g.project.label}</p>
                <NavLink to={projectRoute(g.project.slug)} end className="section-link" aria-label={`${g.project.label} overview`}>
                  Overview
                  <Chevron open={false} />
                </NavLink>
              </div>
            ) : (
              <p className="section-label">{groups.length > 1 ? 'Other repos' : 'Repos'}</p>
            )}
            <ul>
              {g.sources.map((source) => (
                <RepoGroup key={source.slug} source={source} pages={countPages(site, source.slug)} />
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <ToolLinks />
      <Resizer name="sidebar-width" label="Sidebar width" min={200} max={520} initial={268} className="sidebar-resizer" />
    </aside>
  );
}
