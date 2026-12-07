import type { Root } from 'hast';
import { type Components, toJsxRuntime } from 'hast-util-to-jsx-runtime';
import { Children, type ComponentProps, memo, type ReactNode, startTransition, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Fragment, jsx, jsxs } from 'react/jsx-runtime';
import { Link, useLocation } from 'react-router';
import { resolveLink } from '../core/links.ts';
import type { SiteSource } from '../core/types.ts';
import { withCode } from './inline.tsx';
import { Mermaid } from './Mermaid.tsx';
import { FOLD_SUMMARY, SUMMARY_SLOT, foldSections, splitTree } from './tree.ts';
import { parseMarkdown } from './parseClient.ts';
import { useSite, withBase } from './site.ts';

interface Props {
  source: SiteSource;
  file: string;
  markdown: string;
  summary?: string;
  /** Shown under a summary a model wrote. */
  summaryNote?: string;
  onRendered?: () => void;
}

// Source characters in the first piece and in each later one.
const FIRST_CHUNK = 20_000;
const CHUNK = 80_000;

const Chunk = memo(function Chunk({ tree, components }: { tree: Root; components: Partial<Components> }) {
  return toJsxRuntime(tree, { Fragment, jsx, jsxs, components, passNode: true, ignoreInvalidStyle: true });
});

interface ChunksProps {
  chunks: Root[];
  complete: boolean;
  components: Partial<Components>;
  onRendered?: () => void;
}

// Renders the first piece at once and the rest one piece per frame, so a long page shows quickly.
function Chunks({ chunks, complete, components, onRendered }: ChunksProps) {
  const [shown, setShown] = useState(1);
  useEffect(() => {
    if (shown >= chunks.length) {
      if (complete) onRendered?.();
      return;
    }
    const frame = requestAnimationFrame(() => startTransition(() => setShown((n) => n + 1)));
    return () => cancelAnimationFrame(frame);
  }, [shown, chunks.length, complete, onRendered]);
  return chunks.slice(0, shown).map((tree, i) => <Chunk key={i} tree={tree} components={components} />);
}

// Reads the mode itself, so switching it re-renders only the code blocks; the diagrams stay drawn.
function CodeBlock(props: ComponentProps<'pre'>) {
  const { mode } = useSite();
  if (mode !== 'overview') return <pre {...props} />;
  return (
    <details className="code-fold">
      <summary>Show code</summary>
      <pre {...props} />
    </details>
  );
}

// Same elements in both modes, only `hidden` changes, so nothing inside remounts when the mode switches.
function FoldSection({ summary, children }: { summary: string; children: ReactNode }) {
  const { mode } = useSite();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLElement>(null);
  const [heading, ...rest] = Children.toArray(children);

  // From the router, not hashchange: a <Link> to this page with a hash uses pushState, which fires no hashchange.
  const { hash } = useLocation();
  useEffect(() => {
    const id = decodeURIComponent(hash.slice(1));
    if (id && ref.current?.querySelector(`[id="${CSS.escape(id)}"]`)) setOpen(true);
  }, [hash]);

  const folded = mode === 'overview' && !open;
  // React only writes hidden as a boolean; "until-found" lets find-in-page reach the folded text and open it.
  const body = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (folded) body.current?.setAttribute('hidden', 'until-found');
    else body.current?.removeAttribute('hidden');
  }, [folded]);
  useEffect(() => {
    const el = body.current;
    const reveal = () => setOpen(true);
    el?.addEventListener('beforematch', reveal);
    return () => el?.removeEventListener('beforematch', reveal);
  }, []);

  return (
    <section className="fold" ref={ref}>
      {heading}
      {folded && (
        <p className="fold-summary">
          {summary}{' '}
          <button type="button" className="fold-open" onClick={() => setOpen(true)}>
            Read section
          </button>
        </p>
      )}
      <div ref={body}>{rest}</div>
    </section>
  );
}

type Parsed = { id: number; chunks: Root[]; complete: boolean } | { id: number; error: string };
let parsedId = 0;

export const Markdown = memo(function Markdown({ source, file, markdown, summary, summaryNote, onRendered }: Props) {
  const { site, lang, setLang } = useSite();
  const [parsed, setParsed] = useState<Parsed>();

  useEffect(() => {
    let cancelled = false;
    const id = parsedId++;
    const job = parseMarkdown(markdown, (preview) => !cancelled && setParsed({ id, chunks: [preview], complete: false }));
    job.result.then(
      (tree) => !cancelled && setParsed({ id, chunks: splitTree(foldSections(tree), FIRST_CHUNK, CHUNK), complete: true }),
      (e: unknown) => !cancelled && setParsed({ id, error: String(e) }),
    );
    return () => {
      cancelled = true;
      job.cancel();
    };
  }, [markdown]);

  // setLang changes identity with the theme; reading it from a ref keeps a theme switch from re-rendering the page.
  const setLangRef = useRef(setLang);
  useLayoutEffect(() => {
    setLangRef.current = setLang;
  }, [setLang]);

  // A link to a translated file switches language, but only when it names a suffixed variant
  // or is a language toggle on the same page; plain links in translations often point at the base file.
  const linkedLanguage = (route: string, linkedFile: string | undefined): string | undefined => {
    const target = site.pages[route.split('#')[0]!];
    if (!target || Object.keys(target.variants).length < 2) return undefined;
    const found = Object.entries(target.variants).find(([, v]) => v.file === linkedFile)?.[0];
    if (!found || found === lang) return undefined;
    const samePage = Object.values(target.variants).some((v) => v.file === file);
    return found !== source.language || samePage ? found : undefined;
  };

  // biome-ignore lint/correctness/useExhaustiveDependencies: linkedLanguage only reads site, lang, source and file
  const components = useMemo((): Partial<Components> => ({
    a({ href, children, node: _node, ...rest }) {
      if (!href) return <a {...rest}>{children}</a>;
      const link = resolveLink(source, file, href);
      switch (link.kind) {
        case 'page': {
          const switchTo = linkedLanguage(link.href, link.file);
          return (
            <Link
              to={link.href}
              {...(rest as Omit<ComponentProps<typeof Link>, 'to'>)}
              onClick={switchTo ? () => setLangRef.current(switchTo) : undefined}
            >
              {children}
            </Link>
          );
        }
        case 'anchor':
          return (
            <a href={link.href} {...rest}>
              {children}
            </a>
          );
        case 'asset':
          return (
            <a href={withBase(link.href)} {...rest}>
              {children}
            </a>
          );
        case 'missing':
          return (
            <a href={link.href} className="broken-link" title="This link points to a page that is not in the hub" {...rest}>
              {children}
            </a>
          );
        default:
          return (
            <a href={link.href} target="_blank" rel="noreferrer" {...rest}>
              {children}
            </a>
          );
      }
    },
    img({ src, node: _node, ...rest }) {
      const link = typeof src === 'string' ? resolveLink(source, file, src, { image: true }) : undefined;
      const url = link?.kind === 'asset' ? withBase(link.href) : link?.href;
      return <img src={url} alt="" loading="lazy" {...rest} />;
    },
    code({ className, children, node: _node, ...rest }) {
      if (className?.split(' ').includes('language-mermaid')) {
        return <Mermaid code={String(children).trimEnd()} />;
      }
      return (
        <code className={className} {...rest}>
          {children}
        </code>
      );
    },
    div({ node: _node, ...rest }) {
      if (SUMMARY_SLOT in rest) {
        return summary ? (
          <section className="summary" aria-label="In short">
            <p className="summary-label">In short</p>
            <p>{withCode(summary)}</p>
            {summaryNote && <p className="summary-note">{summaryNote}</p>}
          </section>
        ) : null;
      }
      return <div {...rest} />;
    },
    section({ node: _node, children, ...rest }) {
      const summary = (rest as Record<string, unknown>)[FOLD_SUMMARY];
      if (typeof summary === 'string') return <FoldSection summary={summary}>{children}</FoldSection>;
      return <section {...rest}>{children}</section>;
    },
    pre({ children, node, ...rest }) {
      // A Mermaid block should not sit inside a <pre>.
      const child = node?.children[0];
      const isMermaid =
        child?.type === 'element' &&
        child.tagName === 'code' &&
        Array.isArray(child.properties.className) &&
        child.properties.className.includes('language-mermaid');
      if (isMermaid) return <>{children}</>;
      return <CodeBlock {...rest}>{children}</CodeBlock>;
    },
  }), [site, lang, summary, summaryNote, source, file]);

  if (!parsed) return <p className="muted">Loading…</p>;
  if ('error' in parsed) return <p className="error">{parsed.error}</p>;
  return (
    <Chunks key={parsed.id} chunks={parsed.chunks} complete={parsed.complete} components={components} onRendered={onRendered} />
  );
});
