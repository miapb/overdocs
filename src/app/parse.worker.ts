import { markdownToHast, previewSource } from './parse.ts';

// The DOM lib types `self` as a window; in a worker it has the same postMessage and onmessage as a Worker.
const scope = self as unknown as Worker;

const PREVIEW = 20_000;

scope.onmessage = (e: MessageEvent<{ id: number; markdown: string }>) => {
  const { id, markdown } = e.data;
  try {
    const preview = previewSource(markdown, PREVIEW);
    if (preview) scope.postMessage({ id, preview: markdownToHast(preview) });
    scope.postMessage({ id, tree: markdownToHast(markdown) });
  } catch (error) {
    scope.postMessage({ id, error: String(error) });
  }
};
