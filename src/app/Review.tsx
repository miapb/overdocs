import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import type { GeneratedKind, GeneratedText } from '../core/types.ts';
import { Toolbar } from './Toolbar.tsx';
import { GLOSSARY_ROUTE, plural, projectRoute, withBase } from './site.ts';

const reviewUrl = () => withBase('/_hub/review');

const KIND: Record<GeneratedKind, string> = {
  summaries: 'Project summary',
  pages: 'Page summary',
  plain: 'Plain-language page',
  glossary: 'Glossary term',
  diagrams: 'Diagram note',
};

const linkTo = (g: GeneratedText) =>
  g.kind === 'pages' || g.kind === 'plain' ? g.at : g.kind === 'glossary' ? (g.at ? `${GLOSSARY_ROUTE}#${g.at}` : undefined) : projectRoute(g.at);

// Approved text whose source has changed counts as open again.
const isOpen = (g: GeneratedText) => !g.reviewed || g.stale === true;

function Item({ item, onSaved }: { item: GeneratedText; onSaved: (next: GeneratedText) => void }) {
  const [text, setText] = useState(item.text);
  const [status, setStatus] = useState<{ error?: boolean; text: string }>();
  const edited = text.trim() !== item.text;
  const to = linkTo(item);

  const send = async (reviewed: boolean) => {
    setStatus({ text: 'Saving…' });
    try {
      const res = await fetch(reviewUrl(), {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: item.kind, key: item.key, text, reviewed }),
      });
      const body = (await res.json()) as { error?: string };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      const { reviewed: _, ...rest } = item;
      onSaved(reviewed ? { ...rest, text: text.trim(), reviewed: true } : rest);
      setStatus(undefined);
    } catch (e) {
      setStatus({ error: true, text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <li className="review-item">
      <p className="review-head">
        <span className="muted small">{KIND[item.kind]}</span>
        {to ? <Link to={to}>{item.title}</Link> : <strong>{item.title}</strong>}
        {item.reviewed && <span className="review-tag">Approved</span>}
        {item.stale && <span className="review-tag review-tag-stale">Source changed</span>}
      </p>
      <textarea aria-label={`Text of ${item.title}`} value={text} rows={Math.min(10, Math.ceil(text.length / 90) + 1)} onChange={(e) => setText(e.target.value)} />
      <p className="review-actions">
        <span className="muted small">
          Written by {item.model}.{item.stale && ' Its source has changed since; run npm run summarize to write it again.'}
        </span>
        {(!item.reviewed || edited) && (
          <button type="button" className="button primary" disabled={!text.trim() || status?.text === 'Saving…'} onClick={() => void send(true)}>
            {item.reviewed ? 'Save and approve' : edited ? 'Approve with changes' : 'Approve'}
          </button>
        )}
        {item.reviewed && !edited && (
          <button type="button" className="text-button" onClick={() => void send(false)}>
            Withdraw approval
          </button>
        )}
      </p>
      {status && (
        <p className={status.error ? 'error' : 'muted small'} role={status.error ? 'alert' : undefined}>
          {status.text}
        </p>
      )}
    </li>
  );
}

export function Review() {
  const [items, setItems] = useState<GeneratedText[]>();
  const [failed, setFailed] = useState<string>();
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    document.title = 'Review';
    fetch(reviewUrl())
      .then(async (res) => {
        const body = (await res.json()) as GeneratedText[] | { error?: string };
        if (!res.ok || !Array.isArray(body)) throw new Error((body as { error?: string }).error ?? `HTTP ${res.status}`);
        setItems(body);
      })
      .catch((e: unknown) => setFailed(e instanceof Error ? e.message : String(e)));
  }, []);

  const open = items?.filter(isOpen) ?? [];
  const shown = showAll ? items ?? [] : open;
  const replace = (next: GeneratedText) => setItems((list) => list?.map((g) => (g.kind === next.kind && g.key === next.key ? next : g)));

  return (
    <>
      <Toolbar>
        <span aria-current="page">Review</span>
      </Toolbar>
      <article className="content about review">
        <h1>Review</h1>
        <p className="lead">
          Text that <code>npm run summarize</code> wrote. Read each one, correct it if needed and approve it. Approving saves to the
          summarize files next to the config, so the change shows up in the pull request that commits them. A new run of summarize
          drops the approval of text it writes again.
        </p>
        {failed && <p className="error">Could not load the texts: {failed}</p>}
        {items && (
          <p className="review-filter">
            <span className="muted">
              {plural(open.length, 'text')} to review of {items.length}.
            </span>
            <label>
              <input type="checkbox" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} /> Show approved too
            </label>
          </p>
        )}
        {items && shown.length === 0 && <p className="muted">Nothing left to review.</p>}
        <ul className="review-list">
          {shown.map((g) => (
            <Item key={`${g.kind}|${g.key}`} item={g} onSaved={replace} />
          ))}
        </ul>
      </article>
    </>
  );
}
