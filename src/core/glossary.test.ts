import { describe, expect, it } from 'vitest';
import { resolveConfig } from './config.ts';
import { glossaryFrom, readTerms, termCandidates } from './glossary.ts';
import { searchDocs } from './search.ts';
import { buildSite } from './site.ts';

describe('readTerms', () => {
  it('reads tables with a term and a definition column, and skips other tables', () => {
    const md = [
      '| Term | Definition | Avoid |',
      '|---|---|---|',
      '| **portal** (Graph portal) | The product, held in `maplib`. | model |',
      '| triple | One statement. | |',
      '',
      '| en | nb |',
      '|---|---|',
      '| must have | må ha |',
    ].join('\n');
    expect(readTerms(md)).toEqual([
      { term: 'portal', aside: '(Graph portal)', text: 'The product, held in `maplib`.' },
      { term: 'triple', text: 'One statement.' },
    ]);
  });

  it('reads bold-term lists and skips lists that only start in bold', () => {
    const md = '- **DAG**: an Airflow pipeline\n- **ERP:** the order system\n- **PSP** – payment service provider\n- **Note** this is not a term';
    expect(readTerms(md)).toEqual([
      { term: 'DAG', text: 'an Airflow pipeline' },
      { term: 'ERP', text: 'the order system' },
      { term: 'PSP', text: 'payment service provider' },
    ]);
  });
});

describe('glossaryFrom', () => {
  const config = resolveConfig({
    sources: [
      { slug: 'api', label: 'API', local: '.' },
      { slug: 'web', label: 'Web', local: '.' },
    ],
  });
  const inputs = [
    {
      source: config.sources[0]!,
      files: [
        { path: 'docs/glossary.md', content: '# Glossary\n\n- **Order**: what a customer buys\n- **SKU**: stock unit' },
        { path: 'README.md', content: '# API\n\nTakes orders and SKUs, not skus.' },
      ],
      existing: [],
    },
    {
      source: config.sources[1]!,
      files: [
        { path: 'notes.md', content: '---\nglossary: true\n---\n# Words\n\n- **order**: a sale' },
        { path: 'README.md', content: '# Web\n\nShows the SKU of an order.' },
      ],
      existing: [],
    },
  ];
  const { site } = buildSite(config, inputs);
  const terms = glossaryFrom(site, inputs, searchDocs(site, inputs));

  it('merges a term defined in two repos and lists the pages that use it', () => {
    const order = terms.find((t) => t.term === 'Order')!;
    expect(order.id).toBe('order');
    expect(order.definitions.map((d) => [d.source, d.text])).toEqual([
      ['api', 'what a customer buys'],
      ['web', 'a sale'],
    ]);
    expect(order.usedOn).toEqual(['/web']);
  });

  it('matches acronyms only as written', () => {
    const sku = terms.find((t) => t.term === 'SKU')!;
    expect(sku.usedOn).toEqual(['/web']);
    expect(sku.usedCount).toBe(1);
  });
});

describe('termCandidates', () => {
  const config = resolveConfig({
    sources: [
      { slug: 'api', label: 'API', local: '.' },
      { slug: 'web', label: 'Web', local: '.' },
    ],
  });
  const inputs = [
    {
      source: config.sources[0]!,
      files: [
        { path: 'README.md', content: '# API\n\nThe PSP sends a PO over the API. The ERP holds it.' },
        { path: 'docs/a.md', content: '# A\n\nEach PSP has an id. See the ERP.' },
      ],
      existing: [],
    },
    { source: config.sources[1]!, files: [{ path: 'README.md', content: '# Web\n\nShows the PSP and the API.' }], existing: [] },
  ];
  const { site } = buildSite(config, inputs);
  const docs = searchDocs(site, inputs);

  it('finds abbreviations used on two pages, most used first, without common ones', () => {
    expect(termCandidates(site, docs, []).map((c) => c.term)).toEqual(['PSP', 'ERP']);
  });

  it('leaves out defined terms and pages outside the given repos', () => {
    const defined = [{ term: 'erp', id: 'erp', definitions: [], usedOn: [], usedCount: 0 }];
    expect(termCandidates(site, docs, defined, new Set(['web']))).toEqual([]);
    const all = termCandidates(site, docs, defined);
    expect(all.map((c) => c.term)).toEqual(['PSP']);
    expect(all[0]!.snippets).toHaveLength(3);
  });
});
