import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router';
import { ASK_PAGES, ASK_SYSTEM, type AskPage, askPrompt, splitCitations } from '../core/ask.ts';
import { DEFAULT_BASE_URL, streamAnswer } from './ask-client.ts';
import { AskSettingsFields, isReady, useAskSettings } from './ask-settings.tsx';
import { withCode } from './inline.tsx';
import { Resizer } from './Resizer.tsx';
import { type Hit, loadIndex } from './search-index.ts';
import { routeFromPath, sourceOfRoute, useSite } from './site.ts';

export const ASK_PANEL_ID = 'ask-chat';
const ASK_FIELD_ID = 'ask-field';
const ASK_SERVICE_ID = 'ask-service';

const EXAMPLES = ['What does this project do?', 'How do I run it locally?', 'Where does the data come from?'];

interface Exchange {
  id: number;
  question: string;
  model: string;
  pages: AskPage[];
  answer: string;
  state: 'finding' | 'asking' | 'done';
  error: string;
}

function Answer({ text, pages }: { text: string; pages: AskPage[] }) {
  return (
    <div className="ask-answer">
      {text.split(/\n\s*\n/).map((para, i) => (
        <p key={i}>
          {splitCitations(para, pages.length).map((part, j) =>
            typeof part === 'number' ? (
              <Link key={j} to={pages[part - 1]!.route} className="cite" title={pages[part - 1]!.title}>
                {part}
              </Link>
            ) : (
              <span key={j}>{withCode(part)}</span>
            ),
          )}
        </p>
      ))}
    </div>
  );
}

function ExchangeView({ x }: { x: Exchange }) {
  return (
    <li className="ask-exchange">
      <p className="ask-question">{x.question}</p>
      {x.state === 'finding' && <p className="muted small">Finding pages…</p>}
      {x.state === 'asking' && !x.answer && <p className="muted small">Asking {x.model}…</p>}
      {x.answer && <Answer text={x.answer} pages={x.pages} />}
      {x.error && (
        <p className="error small" role="alert">
          {x.error}
        </p>
      )}
      {x.pages.length > 0 && x.state !== 'finding' && (
        <div className="ask-sources">
          <span className="muted small">Pages sent to the model</span>
          <ol>
            {x.pages.map((p) => (
              <li key={p.route}>
                <Link to={p.route} title={p.repo}>
                  {p.title}
                </Link>
              </li>
            ))}
          </ol>
          {x.answer && x.state === 'done' && <span className="muted small">Written by {x.model}. It can be wrong; check the pages.</span>}
        </div>
      )}
    </li>
  );
}

/** The project the current page belongs to, if any. */
function useProjectOfPage(): string | undefined {
  const { site } = useSite();
  const route = routeFromPath(useLocation().pathname);
  const projectPage = /^\/_projects\/([^/]+)/.exec(route)?.[1];
  if (projectPage) return site.projects.some((p) => p.slug === projectPage) ? projectPage : undefined;
  const source = sourceOfRoute(site, route);
  return source ? site.projects.find((p) => p.sources.includes(source))?.slug : undefined;
}

/** Questions about the docs, as a chat beside the page. It stays mounted while hidden, so the thread survives closing. */
export function AskChat({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { site } = useSite();
  const pageProject = useProjectOfPage();
  const [scope, setScope] = useState(pageProject ?? '');
  const [settings] = useAskSettings();
  const [question, setQuestion] = useState('');
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const abort = useRef<AbortController | undefined>(undefined);
  const field = useRef<HTMLTextAreaElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);

  // Follows the page into another project; on a page outside every project the reader's choice stays.
  useEffect(() => {
    if (pageProject) setScope(pageProject);
  }, [pageProject]);

  useEffect(() => {
    if (open) field.current?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => () => abort.current?.abort(), []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scrolls down after each new exchange
  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && atBottom.current) el.scrollTop = el.scrollHeight;
  }, [exchanges]);

  const ready = isReady(settings);
  // Held in state so it does not snap shut once the model is set.
  const [settingsOpen, setSettingsOpen] = useState(!ready);
  const openSettings = () => {
    setSettingsOpen(true);
    requestAnimationFrame(() => document.getElementById(ASK_SERVICE_ID)?.focus());
  };
  const project = site.projects.find((p) => p.slug === scope);
  const scopeLabel = project ? `the ${project.label} docs` : site.projects.length > 0 ? 'all repos' : 'these docs';
  const busy = exchanges.some((x) => x.state !== 'done');
  const last = exchanges.at(-1);
  const status =
    last?.state === 'finding' ? 'Finding pages…' : last?.state === 'asking' && !last.answer ? `Asking ${last.model}…` : last?.answer && last.state === 'done' ? 'Answer ready.' : '';

  const ask = async () => {
    const q = question.trim();
    if (!ready) return openSettings();
    if (busy || !q) return;
    const controller = new AbortController();
    abort.current = controller;
    const id = Date.now();
    const set = (change: Partial<Exchange>) => setExchanges((all) => all.map((x) => (x.id === id ? { ...x, ...change } : x)));
    atBottom.current = true;
    setQuestion('');
    setExchanges((all) => [...all, { id, question: q, model: settings.model, pages: [], answer: '', state: 'finding', error: '' }]);
    const excluded = new Set(site.sources.filter((s) => s.ask === false || (project && !project.sources.includes(s.slug))).map((s) => s.slug));
    try {
      const index = await loadIndex();
      const found: AskPage[] = [];
      for (const hit of index.search(q) as Hit[]) {
        const source = site.pages[hit.route]?.source;
        if (!source || excluded.has(source) || found.some((p) => p.route === hit.route)) continue;
        found.push({ route: hit.route, title: hit.title, repo: hit.source, text: hit.text });
        if (found.length === ASK_PAGES) break;
      }
      if (found.length === 0) {
        set({ state: 'done', error: 'No pages match the question, so there is nothing to answer from. Try other words.' });
        return;
      }
      set({ pages: found, state: 'asking' });
      // Only for the API the config names; another API may reject the value.
      const reasoningEffort = settings.baseUrl === (site.ask?.baseUrl ?? '') ? site.ask?.reasoningEffort : undefined;
      await streamAnswer({ ...settings, reasoningEffort }, ASK_SYSTEM, askPrompt(q, found), (answer) => set({ answer }), controller.signal);
      set({ state: 'done' });
    } catch (e) {
      if (controller.signal.aborted) return set({ state: 'done' });
      set({
        state: 'done',
        error:
          e instanceof TypeError
            ? `Could not reach ${settings.baseUrl || DEFAULT_BASE_URL[settings.provider]}. Is it running, and does it accept calls from this page? Some providers only accept calls from a server.`
            : e instanceof Error
              ? e.message
              : String(e),
      });
    }
  };

  return (
    <aside
      id={ASK_PANEL_ID}
      className="ask-chat"
      aria-label="Ask the docs"
      hidden={!open}
      onClick={(e) => {
        // Over the page, the chat would hide the page a link opens.
        if (e.target instanceof Element && e.target.closest('a[href]:not([target="_blank"])') && !(e.ctrlKey || e.metaKey || e.shiftKey) && window.matchMedia('(max-width: 1300px)').matches) onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'Escape' && !e.defaultPrevented) {
          e.preventDefault();
          onClose();
        }
      }}
    >
      <Resizer name="ask-width" label="Ask width" min={280} max={640} initial={340} direction={-1} className="ask-resizer" />
      <div className="ask-head">
        <h2>Ask</h2>
        {site.projects.length > 0 && (
          <label className="ask-scope">
            <span className="visually-hidden">Answer from</span>
            <select value={scope} onChange={(e) => setScope(e.target.value)}>
              {site.projects.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.label}
                </option>
              ))}
              <option value="">All repos</option>
            </select>
          </label>
        )}
        {exchanges.length > 0 && !busy && (
          <button type="button" className="ask-icon-button" onClick={() => setExchanges([])} title="Clear the questions" aria-label="Clear the questions">
            <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M3 4.5h10M6.5 4.5V3h3v1.5M4.5 4.5l.7 8.5h5.6l.7-8.5" fill="none" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
        )}
        <button
          type="button"
          className="ask-icon-button"
          aria-expanded={settingsOpen}
          aria-controls="ask-model"
          title="Model settings"
          aria-label="Model settings"
          onClick={() => setSettingsOpen(!settingsOpen)}
        >
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M2.5 4.5h6M11.5 4.5h2M2.5 11.5h2M7.5 11.5h6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="10" cy="4.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
            <circle cx="6" cy="11.5" r="1.6" fill="none" stroke="currentColor" strokeWidth="1.4" />
          </svg>
        </button>
        <button type="button" className="ask-icon-button" aria-label="Close Ask" title="Close" onClick={onClose}>
          <svg width="15" height="15" viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 4l8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
          </svg>
        </button>
      </div>

      {/* Outside the thread, so it stays in reach however long the chat gets. */}
      {settingsOpen && (
        <div id="ask-model" className="ask-settings">
          <AskSettingsFields id={ASK_SERVICE_ID} />
          {ready && (
            <button type="button" className="link-button small" onClick={() => setSettingsOpen(false)}>
              Done
            </button>
          )}
        </div>
      )}

      <div
        ref={scroller}
        className="ask-scroll"
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
        }}
      >
        <p className="ask-intro muted small">
          Answers come from the pages the hub's search finds in {scopeLabel}, with links to them. Each question is answered on its own. The
          question and those pages go to the model you chose, with your own key.
        </p>

        {exchanges.length === 0 ? (
          <div className="ask-examples">
            {EXAMPLES.map((example) => (
              <button
                key={example}
                type="button"
                onClick={() => {
                  setQuestion(example);
                  field.current?.focus();
                }}
              >
                {example}
              </button>
            ))}
          </div>
        ) : (
          <ol className="ask-thread" aria-label="Questions and answers">
            {exchanges.map((x) => (
              <ExchangeView key={x.id} x={x} />
            ))}
          </ol>
        )}
      </div>

      <span className="visually-hidden" role="status">
        {status}
      </span>
      <form
        className="ask-composer"
        onSubmit={(e) => {
          e.preventDefault();
          void ask();
        }}
      >
        <label htmlFor={ASK_FIELD_ID} className="visually-hidden">
          Question
        </label>
        <textarea
          ref={field}
          id={ASK_FIELD_ID}
          rows={1}
          value={question}
          placeholder={ready ? 'Ask a question' : settings.model.trim() ? 'Add the API key first' : 'Choose a model first'}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              void ask();
            }
          }}
        />
        {busy ? (
          <button type="button" className="button" onClick={() => abort.current?.abort()}>
            Stop
          </button>
        ) : (
          // Not disabled while the model is missing: it opens the settings, so the reader learns why.
          <button type="submit" className="button primary" disabled={ready && !question.trim()}>
            {ready ? 'Send' : 'Set up'}
          </button>
        )}
      </form>
    </aside>
  );
}
