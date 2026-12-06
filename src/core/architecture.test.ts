import { describe, expect, it } from 'vitest';
import { architectureDiagram } from './architecture.ts';
import type { RepoFacts } from './facts.ts';

const empty: RepoFacts = { packages: [], apis: [], services: [], workflows: [], flows: [], pipelines: [] };

describe('architectureDiagram', () => {
  it('draws repos with their APIs and services, and what uses what', () => {
    const api: RepoFacts = {
      ...empty,
      apis: [{ title: 'Orders "v2"', file: 'openapi.yaml', endpoints: [{ method: 'GET', path: '/o' }] }],
      services: [
        { name: 'api', file: 'compose.yml', ports: [], dependsOn: ['db', 'gone'] },
        { name: 'db', file: 'compose.yml', image: 'docker.io/library/postgres:17', ports: [], dependsOn: [] },
      ],
    };
    const links = [
      { from: 'web', to: 'api', name: '@shop/client', file: 'package.json' },
      { from: 'web', to: 'api', name: '@shop/types', file: 'package.json' },
      { from: 'web', to: 'elsewhere', name: 'x', file: 'package.json' },
    ];
    expect(
      architectureDiagram(
        [
          { slug: 'api', label: 'Shop API', facts: api },
          { slug: 'web', label: 'Web', facts: { ...empty, packages: [{ ecosystem: 'npm', name: 'shop-web', file: 'package.json', scripts: [], dependencies: [] }] } },
          { slug: 'docs', label: 'Docs' },
        ],
        links,
      ),
    ).toBe(
      [
        'flowchart LR',
        '  subgraph r0["Shop API"]',
        '    r0a0{{"Orders #34;v2#34; · 1 endpoint"}}',
        '    r0s0["api"]',
        '    r0s1[("db · docker.io/library/postgres:17")]',
        '  end',
        '  r0s0 --> r0s1',
        '  subgraph r1["Web"]',
        '    r1n["shop-web"]',
        '  end',
        '  subgraph r2["Docs"]',
        '    r2n["Docs"]',
        '  end',
        '  r1 -->|"@shop/client, @shop/types"| r0',
      ].join('\n'),
    );
  });

  it('keeps labels from repo files from breaking the diagram', () => {
    const facts: RepoFacts = {
      ...empty,
      services: [{ name: '`x`]; %% <b>\nend #quot;', file: 'compose.yml', image: 'bitnami/postgresql', ports: [], dependsOn: [] }],
    };
    expect(architectureDiagram([{ slug: 'a', label: 'A', facts }], [])).toContain(
      '    r0s0[("#96;x#96;]; %% #60;b#62; end #35;quot; · bitnami/postgresql")]',
    );
  });

  it('draws Airflow DAGs and dashed arrows from a DAG to the DAGs its datasets trigger, across repos', () => {
    const dag = (name: string, consumes: string[], produces: string[]) => ({ name, file: `dags/${name}.py`, consumes, produces });
    const diagram = architectureDiagram(
      [
        { slug: 'in', label: 'In', facts: { ...empty, pipelines: [dag('pull', [], ['file://raw'])] } },
        { slug: 'wh', label: 'Warehouse', facts: { ...empty, pipelines: [dag('transform', ['file://raw'], ['file://mid']), dag('load', ['file://mid'], [])] } },
      ],
      [],
    );
    expect(diagram).toContain('    r1p0[["transform"]]');
    expect(diagram.split('\n').filter((l) => l.includes('-.->'))).toEqual(['  r0p0 -.-> r1p0', '  r1p0 -.-> r1p1']);
  });
});
