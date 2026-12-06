import { Link } from 'react-router';
import { GLOSSARY_ROUTE, useGlossary } from './site.ts';

const MAX_TERMS = 12;

/** The glossary terms a page uses, with what they mean, for readers who don't know the words. */
export function PageTerms({ route }: { route: string }) {
  const { terms } = useGlossary();
  const used = (terms ?? []).filter((t) => t.usedOn.includes(route)).slice(0, MAX_TERMS);
  if (!used.length) return null;
  return (
    <details className="page-terms">
      <summary>Words used on this page ({used.length})</summary>
      <dl>
        {used.map((t) => (
          <div key={t.id}>
            <dt>
              <Link to={`${GLOSSARY_ROUTE}#${t.id}`}>{t.term}</Link>
            </dt>
            <dd>{t.definitions[0]?.text}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
