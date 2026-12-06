import { useEffect } from 'react';
import { Link } from 'react-router';
import type { RepoGaps } from '../core/gaps.ts';
import { FileLink } from './About.tsx';
import { RepoAvatar } from './Avatar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { pickVariant, plural, useGaps, useSite } from './site.ts';

// Old and unowned pages can run into the hundreds; the full lists are in gaps.json.
const PAGES_SHOWN = 20;

function More({ count }: { count: number }) {
  return count > PAGES_SHOWN ? <li className="muted">and {count - PAGES_SHOWN} more</li> : null;
}

function RepoSection({ gaps }: { gaps: RepoGaps }) {
  const { site, lang } = useSite();
  const source = site.sources.find((s) => s.slug === gaps.source);
  if (!source) return null;
  const title = (route: string) => {
    const page = site.pages[route];
    return page ? pickVariant(page, lang, source.language)[1].title : route;
  };
  return (
    <section className="gap-repo">
      <h2>
        <RepoAvatar slug={source.slug} />
        {source.label}
      </h2>
      {gaps.undocumented.length > 0 && (
        <>
          <h3>Not named on any of its pages ({gaps.undocumented.length})</h3>
          <ul>
            {gaps.undocumented.map((u) => (
              <li key={`${u.kind}|${u.name}|${u.file}`}>
                {u.kind} <strong>{u.name}</strong> <span className="muted small">in</span> <FileLink source={source} file={u.file} />
              </li>
            ))}
          </ul>
        </>
      )}
      {gaps.deadLinks.length > 0 && (
        <>
          <h3>Links that lead nowhere ({gaps.deadLinks.length})</h3>
          <ul>
            {gaps.deadLinks.map((d) => (
              <li key={`${d.route}|${d.url}`}>
                <Link to={d.route}>{title(d.route)}</Link> <span className="muted small">links to</span> <code>{d.url}</code>
                {d.count > 1 && <span className="muted small"> ({d.count} times)</span>}
              </li>
            ))}
          </ul>
        </>
      )}
      {gaps.stale.length > 0 && (
        <>
          <h3>
            Not changed for over {site.staleAfterDays} days ({gaps.stale.length})
          </h3>
          <ul>
            {gaps.stale.slice(0, PAGES_SHOWN).map((s) => (
              <li key={s.route}>
                <Link to={s.route}>{title(s.route)}</Link>{' '}
                <span className="muted small">last changed {new Date(s.date).toLocaleDateString(lang, { day: 'numeric', month: 'short', year: 'numeric' })}</span>
              </li>
            ))}
            <More count={gaps.stale.length} />
          </ul>
        </>
      )}
      {gaps.unowned.length > 0 && (
        <>
          <h3>Without an owner ({gaps.unowned.length})</h3>
          <ul>
            {gaps.unowned.slice(0, PAGES_SHOWN).map((route) => (
              <li key={route}>
                <Link to={route}>{title(route)}</Link>
              </li>
            ))}
            <More count={gaps.unowned.length} />
          </ul>
        </>
      )}
    </section>
  );
}

export function Gaps() {
  const { site } = useSite();
  const { gaps, failed } = useGaps();

  useEffect(() => {
    document.title = `Doc gaps · ${site.title}`;
  }, [site.title]);

  return (
    <>
      <Toolbar>
        <span aria-current="page">Doc gaps</span>
      </Toolbar>
      <article className="content about gaps">
        <h1>Doc gaps</h1>
        <p className="lead">
          Airflow DAGs, APIs, services and packages that a repo's code declares but none of its pages names, links in the docs to
          files that are not there, pages nobody has changed for a long time, and pages without an owner in a repo that names
          owners. A name can also be missing because a page writes it differently.
        </p>
        {gaps && <p className="muted">{plural(gaps.length, 'repo')} with gaps.</p>}
        {failed && <p className="error">Could not load the gaps.</p>}
        {gaps?.map((g) => (
          <RepoSection key={g.source} gaps={g} />
        ))}
      </article>
    </>
  );
}
