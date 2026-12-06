import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import type { Change } from '../core/changes.ts';
import { RepoAvatar } from './Avatar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { pickVariant, plural, useChanges, useSite } from './site.ts';

const PAGE_SIZE = 100;

const day = (iso: string, lang: string) =>
  new Date(iso).toLocaleDateString(lang, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });

export function ChangeRow({ change }: { change: Change }) {
  const { site, lang } = useSite();
  const source = site.sources.find((s) => s.slug === change.source);
  if (!source) return null;
  const title = (route: string) => {
    const page = site.pages[route];
    return page ? pickVariant(page, lang, source.language)[1].title : route;
  };
  // Many packages have a page called Changelog; the folder tells them apart.
  const titles = change.pages.map(title);
  const label = (route: string, i: number) => {
    const folder = site.pages[route]?.key.split('/').slice(0, -1).pop();
    return titles.indexOf(titles[i]!) !== titles.lastIndexOf(titles[i]!) && folder ? `${titles[i]} (${folder})` : titles[i];
  };
  return (
    <li className="change">
      <RepoAvatar slug={source.slug} />
      <div className="change-text">
        <div>
          {change.url ? (
            <a href={change.url} target="_blank" rel="noreferrer" className="change-subject">
              {change.subject}
            </a>
          ) : (
            <span className="change-subject">{change.subject}</span>
          )}
        </div>
        <div className="muted small">
          {source.label}
          {change.pages.length > 0 && (
            <>
              {' · '}
              {change.pages.map((route, i) => (
                <span key={route}>
                  {i > 0 && ', '}
                  <Link to={route}>{label(route, i)}</Link>
                </span>
              ))}
            </>
          )}
          {!change.filesKnown && ' · which pages changed is not known for GitHub repos'}
        </div>
      </div>
    </li>
  );
}

export function Changes() {
  const { site, lang } = useSite();
  const { changes, failed } = useChanges();
  const [params, setParams] = useSearchParams();
  const filter = params.get('in') ?? '';
  const [limit, setLimit] = useState(PAGE_SIZE);

  useEffect(() => {
    document.title = `What changed · ${site.title}`;
  }, [site.title]);

  const project = site.projects.find((p) => p.slug === filter);
  const shown = (changes?.changes ?? []).filter((c) => !filter || (project ? project.sources.includes(c.source) : c.source === filter));
  const days = new Map<string, Change[]>();
  for (const c of shown.slice(0, limit)) {
    // Swedish dates are YYYY-MM-DD: a day key in the reader's time zone.
    const key = new Date(c.date).toLocaleDateString('sv');
    days.set(key, [...(days.get(key) ?? []), c]);
  }

  return (
    <>
      <Toolbar>
        <span aria-current="page">What changed</span>
      </Toolbar>
      <article className="content about changes">
        <h1>What changed</h1>
        <p className="lead">Commits that changed pages in the hub{changes && `, since ${new Date(changes.since).toLocaleDateString(lang)}`}.</p>
        <label className="changes-filter">
          <span>Show</span>
          <select
            value={filter}
            onChange={(e) => {
              setParams(e.target.value ? { in: e.target.value } : {}, { replace: true });
              setLimit(PAGE_SIZE);
            }}
          >
            <option value="">All repos</option>
            {site.projects.length > 0 && (
              <optgroup label="Projects">
                {site.projects.map((p) => (
                  <option key={p.slug} value={p.slug}>
                    {p.label}
                  </option>
                ))}
              </optgroup>
            )}
            <optgroup label="Repos">
              {site.sources.map((s) => (
                <option key={s.slug} value={s.slug}>
                  {s.label}
                </option>
              ))}
            </optgroup>
          </select>
          {changes && <span className="muted small">{plural(shown.length, 'change')}</span>}
        </label>
        {failed && <p className="error">Could not load the changes.</p>}
        {changes && shown.length === 0 && <p className="muted">No changes to pages in this time.</p>}
        {[...days].map(([key, list]) => (
          <section key={key}>
            <h2 className="change-day">{day(list[0]!.date, lang)}</h2>
            <ul className="change-list">
              {list.map((c) => (
                <ChangeRow key={`${c.source}|${c.hash}`} change={c} />
              ))}
            </ul>
          </section>
        ))}
        {shown.length > limit && (
          <button type="button" className="button" onClick={() => setLimit(limit + PAGE_SIZE)}>
            Show older changes
          </button>
        )}
      </article>
    </>
  );
}
