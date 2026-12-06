import MiniSearch, { type SearchResult } from 'minisearch';
import { CONTENT_BASE } from '../core/links.ts';
import type { SearchDoc } from '../core/search.ts';
import { withBase } from './site.ts';

let index: Promise<MiniSearch<SearchDoc>> | undefined;

export function loadIndex(): Promise<MiniSearch<SearchDoc>> {
  index ??= fetch(withBase(`${CONTENT_BASE}/search.json`))
    .then((r) => {
      if (!r.ok) throw new Error(`search.json: ${r.status}`);
      return r.json() as Promise<SearchDoc[]>;
    })
    .then((docs) => {
      const search = new MiniSearch<SearchDoc>({
        fields: ['title', 'text'],
        storeFields: ['route', 'lang', 'source', 'title', 'text'],
        searchOptions: { boost: { title: 3 }, prefix: true, fuzzy: 0.2 },
      });
      search.addAll(docs);
      return search;
    })
    .catch((e: unknown) => {
      index = undefined;
      throw e;
    });
  return index;
}

export type Hit = SearchResult & Pick<SearchDoc, 'route' | 'lang' | 'source' | 'title' | 'text'>;
