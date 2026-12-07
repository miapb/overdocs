import { describe, expect, it, vi } from 'vitest';
import { PAGE_SYSTEM, pagePrompt, promptHash, reviewEntry, summarize, summaryPrompt } from './summarize.ts';

const project = { slug: 'shop', label: 'Shop', description: 'The web shop.', sources: ['api', 'web'] };

describe('summaryPrompt', () => {
  it('holds READMEs, code facts and flows, and cuts long READMEs', () => {
    const prompt = summaryPrompt({
      project,
      repos: [
        {
          slug: 'api',
          label: 'Shop API',
          readme: 'x'.repeat(7000),
          facts: {
            packages: [],
            apis: [{ title: 'Orders', file: 'openapi.yaml', endpoints: [{ method: 'GET', path: '/o' }] }],
            services: [],
            workflows: [],
            flows: [],
            pipelines: [{ name: 'nightly', file: 'dags/n.py', description: 'Load orders', consumes: [], produces: [] }],
          },
        },
        { slug: 'web', label: 'Web' },
      ],
      flows: [{ from: 'api', to: 'web', data: 'Orders', inferred: true, repo: 'web', file: 'package.json' }],
    });
    expect(prompt).toContain('Description: The web shop.');
    expect(prompt).toContain(`${'x'.repeat(6000)}\n[README cut]`);
    expect(prompt).toContain('- API Orders with 1 endpoints');
    expect(prompt).toContain('- Airflow DAG nightly: Load orders');
    expect(prompt).toContain('## Repository Web (web)\n\n(no README)');
    expect(prompt).toContain('- api -> web: Orders (guessed)');
  });

  it('hashes model and prompt together', () => {
    expect(promptHash('a', 'p')).not.toBe(promptHash('b', 'p'));
    expect(promptHash('a', 'p')).toBe(promptHash('a', 'p'));
    expect(promptHash('a', 'p', PAGE_SYSTEM)).not.toBe(promptHash('a', 'p'));
  });

  it('builds a page prompt and cuts long pages', () => {
    const prompt = pagePrompt({ repo: 'Shop API', title: 'Setup', markdown: 'y'.repeat(9000) });
    expect(prompt.startsWith('Repository: Shop API\nPage: Setup\n\n')).toBe(true);
    expect(prompt.endsWith(`${'y'.repeat(10)}\n[page cut]`)).toBe(true);
  });
});

// Split at awkward places like a real stream.
const stream = (text: string) => {
  const chunks = text.match(/[\s\S]{1,7}/g)!;
  return new Response(
    new ReadableStream({
      start(c) {
        for (const s of chunks) c.enqueue(new TextEncoder().encode(s));
        c.close();
      },
    }),
  );
};
const event = (content: string) => JSON.stringify({ choices: [{ delta: { content } }] });
const sse = (...parts: string[]) => stream([...parts.map((p) => `data: ${event(p)}\n\n`), 'data: [DONE]\n\n'].join(''));

describe('summarize', () => {
  it('streams from an OpenAI-compatible endpoint and drops thinking', async () => {
    const fetchImpl = vi.fn(async () => sse('<think>hmm', '</think>\nThe shop ', 'sells things.'));
    const llm = { baseUrl: 'http://localhost:11434/v1/', model: 'm', reasoningEffort: 'none' };
    expect(await summarize(llm, 'prompt', fetchImpl as unknown as typeof fetch)).toBe('The shop sells things.');
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('http://localhost:11434/v1/chat/completions');
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'm',
      stream: true,
      reasoning_effort: 'none',
      messages: [{ role: 'system' }, { role: 'user', content: 'prompt' }],
    });
  });

  it('sends the system prompt it is given', async () => {
    const fetchImpl = vi.fn(async () => sse('Short.'));
    await summarize({ baseUrl: 'http://x', model: 'm' }, 'p', fetchImpl as unknown as typeof fetch, PAGE_SYSTEM);
    const [, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string).messages[0]).toEqual({ role: 'system', content: PAGE_SYSTEM });
  });

  it('drops thinking whose opening tag the model template left out', async () => {
    const fetchImpl = async () => sse('first I think\n</think>\n\nThe answer.');
    expect(await summarize({ baseUrl: 'http://x', model: 'm' }, 'p', fetchImpl as unknown as typeof fetch)).toBe('The answer.');
  });

  it('reads CRLF, comments, data: without a space and a last line without a newline', async () => {
    const fetchImpl = async () => stream(`: ping\r\ndata: ${event('The ')}\r\n\r\ndata:${event('answer.')}`);
    expect(await summarize({ baseUrl: 'http://x', model: 'm' }, 'p', fetchImpl as unknown as typeof fetch)).toBe('The answer.');
  });

  it('reports an error sent in the stream', async () => {
    const fetchImpl = async () => stream('data: {"error":{"message":"out of memory"}}\n\n');
    await expect(summarize({ baseUrl: 'http://x', model: 'm' }, 'p', fetchImpl as unknown as typeof fetch)).rejects.toThrow(/out of memory/);
  });

  it('needs the key when apiKeyEnv is set, and reports HTTP errors', async () => {
    await expect(summarize({ baseUrl: 'http://x', model: 'm', apiKeyEnv: 'OVERDOCS_TEST_MISSING_KEY' }, 'p')).rejects.toThrow(
      /Set OVERDOCS_TEST_MISSING_KEY/,
    );
    const fail = async () => new Response('model not found', { status: 404 });
    await expect(summarize({ baseUrl: 'http://x', model: 'm' }, 'p', fail as unknown as typeof fetch)).rejects.toThrow(/404: model not found/);
  });
});

describe('reviewEntry', () => {
  const saved = { shop: { hash: 'h', model: 'm', text: 'Draft.', generatedAt: '2026-01-01T00:00:00Z' } };

  it('approves the corrected text and keeps the hash, so the text is not written again', () => {
    expect(reviewEntry(saved, 'shop', { reviewed: true, text: ' Fixed. ' }).shop).toEqual({ ...saved.shop, text: 'Fixed.', reviewed: true });
  });

  it('takes an approval back and keeps the text', () => {
    const approved = reviewEntry(saved, 'shop', { reviewed: true, text: 'Fixed.' });
    expect(reviewEntry(approved, 'shop', { reviewed: false }).shop).toEqual({ ...saved.shop, text: 'Fixed.' });
  });

  it('refuses an unknown key and empty text', () => {
    expect(() => reviewEntry(saved, 'toString', { reviewed: false })).toThrow('Unknown text.');
    expect(() => reviewEntry(saved, 'shop', { reviewed: true, text: '  ' })).toThrow('The text is empty.');
  });
});
