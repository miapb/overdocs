import type { Root } from 'hast';

type Reply = { id: number; preview: Root } | { id: number; tree: Root } | { id: number; error: string };
interface Entry {
  result: Promise<Root>;
  preview?: Root;
  listeners: Set<(tree: Root) => void>;
}

const CACHE_SIZE = 8;
const cache = new Map<string, Entry>();
const pending = new Map<number, { entry: Entry; resolve: (tree: Root) => void; reject: (error: Error) => void }>();
let worker: Worker | undefined;
let nextId = 0;

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e: MessageEvent<Reply>) => {
      const job = pending.get(e.data.id);
      if (!job) return;
      if ('preview' in e.data) {
        job.entry.preview = e.data.preview;
        for (const listener of job.entry.listeners) listener(e.data.preview);
        return;
      }
      pending.delete(e.data.id);
      delete job.entry.preview;
      job.entry.listeners.clear();
      if ('tree' in e.data) job.resolve(e.data.tree);
      else job.reject(new Error(e.data.error));
    };
    // A worker that fails to load or crashes would otherwise leave pages on "Loading…".
    worker.onerror = (e) => {
      e.preventDefault();
      for (const job of pending.values()) job.reject(new Error(e.message || 'The markdown parser stopped'));
      pending.clear();
      worker?.terminate();
      worker = undefined;
    };
  }
  return worker;
}

// Parses off the main thread, so a long page does not freeze the app. While a long page is parsed,
// onPreview gets the parsed start of it. Recent pages are kept.
export function parseMarkdown(markdown: string, onPreview?: (tree: Root) => void): { result: Promise<Root>; cancel: () => void } {
  let entry = cache.get(markdown);
  if (entry) {
    cache.delete(markdown);
  } else {
    const id = nextId++;
    const created = { listeners: new Set() } as unknown as Entry;
    created.result = new Promise<Root>((resolve, reject) => pending.set(id, { entry: created, resolve, reject }));
    created.result.catch(() => cache.get(markdown) === created && cache.delete(markdown));
    getWorker().postMessage({ id, markdown });
    entry = created;
  }
  cache.set(markdown, entry);
  if (cache.size > CACHE_SIZE) cache.delete(cache.keys().next().value!);

  if (onPreview) {
    const preview = entry.preview;
    if (preview) queueMicrotask(() => onPreview(preview));
    entry.listeners.add(onPreview);
  }
  const listeners = entry.listeners;
  return { result: entry.result, cancel: () => onPreview && listeners.delete(onPreview) };
}
