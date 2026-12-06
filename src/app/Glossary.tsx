import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router';
import type { GlossaryTerm } from '../core/glossary.ts';
import { withCode } from './inline.tsx';
import { Toolbar } from './Toolbar.tsx';
import { pickVariant, plural, repoColor, useGlossary, useSite } from './site.ts';

function Term({ term }: { term: GlossaryTerm }) {
  const { site, lang } = useSite();
  const title = (route: string) => {
    const page = site.pages[route];
    const source = site.sources.find((s) => s.slug === page?.source);
    return page && source ? pickVariant(page, lang, source.language)[1].title : route;
  };
  const label = (slug: string) => site.sources.find((s) => s.slug === slug)?.label ?? slug;
  return (
    <section className="term" id={term.id}>
      <h2>
        <a href={`#${term.id}`}>{term.term}</a>
      </h2>
      {term.definitions.map((d, i) => (
        <div key={i} className="term-definition">
          <p>
            {d.aside && <span className="muted">{withCode(d.aside)} </span>}
            {withCode(d.text)}
          </p>
          {d.source && d.route ? (
            <p className="muted small">
              <span className="dot" style={{ background: repoColor(site, d.source) }} aria-hidden="true" />
              {label(d.source)} · <Link to={d.route}>{title(d.route)}</Link>
            </p>
          ) : (
            <p className="muted small">
              Written by {d.model} from the pages below{d.stale ? ', which have changed since' : ''}.{' '}
              {d.reviewed ? 'Checked by a person.' : 'It can be wrong.'}
            </p>
          )}
        </div>
      ))}
      {term.usedCount > 0 && (
        <details className="term-used">
          <summary>Used on {plural(term.usedCount, term.definitions.some((d) => d.route) ? 'other page' : 'page')}</summary>
          <ul>
            {term.usedOn.map((route) => (
              <li key={route}>
                <Link to={route}>{title(route)}</Link>
                <span className="muted small"> · {label(site.pages[route]?.source ?? '')}</span>
              </li>
            ))}
            {term.usedCount > term.usedOn.length && <li className="muted">and {term.usedCount - term.usedOn.length} more</li>}
          </ul>
        </details>
      )}
    </section>
  );
}

export function Glossary() {
  const { site } = useSite();
  const { terms, failed } = useGlossary();
  const { hash } = useLocation();
  const [filter, setFilter] = useState('');

  useEffect(() => {
    document.title = `Glossary · ${site.title}`;
  }, [site.title]);

  // The terms load after the page, so a link to one has nothing to scroll to at first.
  useEffect(() => {
    if (terms && hash) document.getElementById(decodeURIComponent(hash.slice(1)))?.scrollIntoView();
  }, [terms, hash]);

  const needle = filter.trim().toLowerCase();
  const shown = (terms ?? []).filter(
    (t) => !needle || t.term.toLowerCase().includes(needle) || t.definitions.some((d) => d.text.toLowerCase().includes(needle)),
  );

  return (
    <>
      <Toolbar>
        <span aria-current="page">Glossary</span>
      </Toolbar>
      <article className="content about glossary">
        <h1>Glossary</h1>
        <p className="lead">
          Terms defined on the glossary pages of the repos, with the pages that use them. A term defined in more than one place shows each
          definition{terms?.some((t) => t.definitions.some((d) => d.model)) && ', and terms no repo defines may be explained by a language model'}.
        </p>
        <label className="changes-filter">
          <span>Find</span>
          <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Term or word in a definition" />
          {terms && <span className="muted small">{plural(shown.length, 'term')}</span>}
        </label>
        {failed && <p className="error">Could not load the glossary.</p>}
        {terms && shown.length === 0 && <p className="muted">No terms match.</p>}
        {shown.map((t) => (
          <Term key={t.id} term={t} />
        ))}
      </article>
    </>
  );
}
