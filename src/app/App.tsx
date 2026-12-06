import { useEffect, useLayoutEffect, useMemo, useState } from 'react';
import { Link, Route, Routes } from 'react-router';
import type { SiteData } from '../core/types.ts';
import { About } from './About.tsx';
import { ChangeRow, Changes } from './Changes.tsx';
import { AskChat } from './Ask.tsx';
import { RepoAvatar } from './Avatar.tsx';
import { Gaps } from './Gaps.tsx';
import { Glossary } from './Glossary.tsx';
import { Page } from './Page.tsx';
import { Preferences } from './Preferences.tsx';
import { Project } from './Project.tsx';
import { Review } from './Review.tsx';
import { Settings } from './Settings.tsx';
import { Sidebar } from './Sidebar.tsx';
import { Toolbar } from './Toolbar.tsx';
import {
  CHANGES_ROUTE,
  GLOSSARY_ROUTE,
  GAPS_ROUTE,
  PREFERENCES_ROUTE,
  REVIEW_ROUTE,
  type ReadingMode,
  SiteContext,
  type Theme,
  countPages,
  fetchSite,
  initials,
  navTitle,
  plural,
  projectRoute,
  useChanges,
  useSite,
} from './site.ts';

const LANG_KEY = 'overdocs.lang';
const MODE_KEY = 'overdocs.mode';
const THEME_KEY = 'overdocs.theme';

function stored<T extends string>(key: string, allowed: readonly T[], fallback: T): T {
  const value = localStorage.getItem(key);
  return allowed.includes(value as T) ? (value as T) : fallback;
}

function usePrefersDark(): boolean {
  const query = useMemo(() => window.matchMedia('(prefers-color-scheme: dark)'), []);
  const [dark, setDark] = useState(query.matches);
  useEffect(() => {
    const onChange = () => setDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, [query]);
  return dark;
}

function RecentChanges() {
  const { changes } = useChanges();
  const recent = changes?.changes.slice(0, 5) ?? [];
  if (recent.length === 0) return null;
  return (
    <>
      <h2>Recently changed</h2>
      <ul className="change-list">
        {recent.map((c) => (
          <ChangeRow key={`${c.source}|${c.hash}`} change={c} />
        ))}
      </ul>
      <p>
        <Link to={CHANGES_ROUTE}>All changes</Link>
      </p>
    </>
  );
}

function Home() {
  const { site, lang } = useSite();
  useEffect(() => {
    document.title = site.title;
  }, [site.title]);
  const pageCount = Object.keys(site.pages).length;
  return (
    <>
      <Toolbar />
      <article className="content home">
        <h1>{site.title}</h1>
        <p className="lead">
          {site.sources.length} {site.sources.length === 1 ? 'repository' : 'repositories'}, {pageCount}{' '}
          {pageCount === 1 ? 'page' : 'pages'}.
        </p>
        {site.projects.length > 0 && (
          <>
            <h2>Projects</h2>
            <ul className="repo-list">
              {site.projects.map((p) => (
                <li key={p.slug}>
                  <Link to={projectRoute(p.slug)} className="repo-item">
                    <span className="avatar avatar-project" aria-hidden="true">
                      {initials(p.label)}
                    </span>
                    <span className="repo-item-text">
                      <span className="repo-item-title">{p.label}</span>
                      {p.description && <span className="muted">{p.description}</span>}
                    </span>
                    <span className="repo-item-meta">{plural(p.sources.length, 'repo')}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </>
        )}
        <RecentChanges />
        <h2>Repos</h2>
        <ul className="repo-list">
          {site.sources.map((s) => {
            const homePage = s.home ? site.pages[s.home] : undefined;
            const first = s.nav[0];
            const to = s.home ?? first?.route;
            const subtitle = homePage
              ? (homePage.variants[lang] ?? homePage.variants[s.language] ?? Object.values(homePage.variants)[0])?.title
              : first && navTitle(first, lang, s.language);
            const count = countPages(site, s.slug);
            const body = (
              <>
                <RepoAvatar slug={s.slug} />
                <span className="repo-item-text">
                  <span className="repo-item-title">{s.label}</span>
                  {subtitle && subtitle !== s.label && <span className="muted">{subtitle}</span>}
                </span>
                <span className="repo-item-meta">
                  {s.branch} · {count} {count === 1 ? 'page' : 'pages'}
                </span>
              </>
            );
            return (
              <li key={s.slug}>
                {to ? (
                  <Link to={to} className="repo-item">
                    {body}
                  </Link>
                ) : (
                  <span className="repo-item">{body}</span>
                )}
              </li>
            );
          })}
        </ul>
      </article>
    </>
  );
}

export function App() {
  const [site, setSite] = useState<SiteData>();
  const [error, setError] = useState<string>();
  const [lang, setLangState] = useState<string>(() => localStorage.getItem(LANG_KEY) ?? '');
  const [mode, setModeState] = useState<ReadingMode>(() => stored(MODE_KEY, ['developer', 'overview'], 'developer'));
  const [theme, setThemeState] = useState<Theme>(() => stored(THEME_KEY, ['light', 'dark', 'auto'], 'auto'));
  const prefersDark = usePrefersDark();
  const dark = theme === 'dark' || (theme === 'auto' && prefersDark);
  const [askOpen, setAskOpen] = useState(false);

  useEffect(() => {
    fetchSite().then(setSite, (e: unknown) => setError(String(e)));
  }, []);

  // Before child effects, so diagrams read the new theme's colours.
  useLayoutEffect(() => {
    const root = document.documentElement;
    if (theme === 'auto') delete root.dataset.theme;
    else root.dataset.theme = theme;
  }, [theme]);

  const state = useMemo(() => {
    if (!site) return undefined;
    const current = site.languages.includes(lang) ? lang : site.defaultLanguage;
    return {
      site,
      lang: current,
      setLang: (l: string) => {
        localStorage.setItem(LANG_KEY, l);
        setLangState(l);
      },
      mode,
      setMode: (m: ReadingMode) => {
        localStorage.setItem(MODE_KEY, m);
        setModeState(m);
      },
      theme,
      setTheme: (t: Theme) => {
        localStorage.setItem(THEME_KEY, t);
        setThemeState(t);
      },
      dark,
      askOpen,
      setAskOpen,
    };
  }, [site, lang, mode, theme, dark, askOpen]);

  useEffect(() => {
    if (state) document.documentElement.lang = state.lang;
  }, [state]);

  if (error) return <p className="error app-error">{error}</p>;
  if (!state) return <p className="muted app-error">Loading…</p>;

  return (
    <SiteContext.Provider value={state}>
      <div className={askOpen ? 'layout ask-open' : 'layout'}>
        <Sidebar />
        <main className="panel">
          <Routes>
            <Route path="/" element={<Home />} />
            <Route path="/:slug/_about" element={<About />} />
            <Route path="/_projects/:slug" element={<Project />} />
            <Route path={CHANGES_ROUTE} element={<Changes />} />
            <Route path={GLOSSARY_ROUTE} element={<Glossary />} />
            <Route path={GAPS_ROUTE} element={<Gaps />} />
            <Route path={PREFERENCES_ROUTE} element={<Preferences />} />
            {import.meta.env.DEV && <Route path="/_settings" element={<Settings />} />}
            {import.meta.env.DEV && <Route path={REVIEW_ROUTE} element={<Review />} />}
            <Route path="*" element={<Page />} />
          </Routes>
        </main>
        {state.site.ask && (
          <AskChat
            open={askOpen}
            onClose={() => {
              setAskOpen(false);
              document.querySelector<HTMLElement>('.ask-toggle')?.focus();
            }}
          />
        )}
      </div>
    </SiteContext.Provider>
  );
}
