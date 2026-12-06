import { describe, expect, it } from 'vitest';
import type { RepoFacts } from './facts.ts';
import { flowDiagram, projectFlows } from './flows.ts';

const facts = (f: Partial<RepoFacts>): RepoFacts => ({ packages: [], apis: [], services: [], workflows: [], flows: [], pipelines: [], ...f });

describe('projectFlows', () => {
  const api = {
    slug: 'api',
    label: 'Order service',
    facts: facts({
      apis: [{ title: 'Orders', file: 'openapi.yaml', endpoints: [] }],
      flows: [
        { direction: 'writes', other: 'Orders DB', data: 'orders', file: 'overdocs.yml' },
        { direction: 'reads', other: 'payments', data: 'payment status', how: 'webhook', file: 'overdocs.yml' },
      ],
    }),
  };
  const web = { slug: 'web', label: 'Web', facts: facts({}) };
  const stats = { slug: 'stats', label: 'Stats', facts: facts({ flows: [{ direction: 'reads', other: 'order service', file: 'overdocs.yml' }] }) };
  const links = [
    { from: 'web', to: 'api', name: '@shop/api-client', file: 'package.json' },
    { from: 'stats', to: 'api', name: '@shop/api-client', file: 'package.json' },
    { from: 'web', to: 'api', name: '@shop/ui', file: 'package.json' },
  ];

  it('turns declared reads and writes into flows, matching repos by slug or label', () => {
    const flows = projectFlows([api, web, stats], links);
    expect(flows.filter((f) => !f.inferred)).toEqual([
      { from: 'api', to: 'Orders DB', data: 'orders', how: undefined, inferred: false, repo: 'api', file: 'overdocs.yml' },
      { from: 'payments', to: 'api', data: 'payment status', how: 'webhook', inferred: false, repo: 'api', file: 'overdocs.yml' },
      { from: 'api', to: 'stats', data: undefined, how: undefined, inferred: false, repo: 'stats', file: 'overdocs.yml' },
    ]);
  });

  it('infers an API call from a client package, unless the pair is declared', () => {
    const inferred = projectFlows([api, web, stats], links).filter((f) => f.inferred);
    expect(inferred).toEqual([
      { from: 'api', to: 'web', data: 'Orders', how: 'calls its API through @shop/api-client', inferred: true, repo: 'web', file: 'package.json' },
    ]);
  });

  it('matches client names as whole words and other systems case-insensitively', () => {
    const capital = [{ from: 'web', to: 'api', name: '@shop/capital', file: 'package.json' }];
    expect(projectFlows([api, web], capital).filter((f) => f.inferred)).toEqual([]);
    const db = (other: string) => ({ direction: 'writes' as const, other, data: 'orders', file: 'overdocs.yml' });
    const twice = { ...web, facts: facts({ flows: [db('Orders DB'), db('orders db')] }) };
    expect(projectFlows([twice], []).map((f) => f.to)).toEqual(['Orders DB']);
  });

  it('draws repos as boxes, other systems as cylinders and inferred flows dashed', () => {
    const flows = projectFlows([api, web], links);
    expect(flowDiagram(flows, [api, web])).toBe(
      [
        'flowchart LR',
        '  n0("Order service")',
        '  n1[("Orders DB")]',
        '  n0 -->|"orders"| n1',
        '  n2[("payments")]',
        '  n2 -->|"payment status"| n0',
        '  n3("Web")',
        '  n0 -.->|"Orders"| n3',
      ].join('\n'),
    );
  });
});

describe('Airflow dataset flows', () => {
  const dag = (name: string, consumes: string[], produces: string[]) => ({ name, file: `dags/${name}.py`, consumes, produces });
  const ingest = { slug: 'ingest', label: 'Ingest', facts: facts({ pipelines: [dag('pull', [], ['file://raw'])] }) };
  const build = {
    slug: 'build',
    label: 'Build',
    facts: facts({ pipelines: [dag('transform', ['file://raw', 'file://ref'], ['file://mid']), dag('load', ['file://mid'], ['file://out.csv'])] }),
  };

  it('links the repo that updates a dataset to the repos that wait for it, with inputs and outputs from outside', () => {
    expect(projectFlows([build], [], [ingest, build]).map(({ from, to, data, repo }) => ({ from, to, data, repo }))).toEqual([
      { from: 'ingest', to: 'build', data: 'raw', repo: 'build' },
      { from: 'ref', to: 'build', data: 'ref', repo: 'build' },
      { from: 'build', to: 'out.csv', data: 'out.csv', repo: 'build' },
    ]);
  });

  it('does not repeat a dataset name on the arrow to its own node', () => {
    const flows = projectFlows([build], [], [build]);
    expect(flowDiagram(flows, [build]).split('\n').filter((l) => l.includes('-->'))).toEqual([
      '  n0 --> n1',
      '  n2 --> n1',
      '  n1 --> n3',
    ]);
  });
});
