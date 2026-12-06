import { describe, expect, it } from 'vitest';
import { flowDiagram } from './flows.ts';
import { readableDiagram } from './project-diagrams.ts';

describe('readableDiagram', () => {
  it('names the parts and arrows, and lists repos without arrows', () => {
    const mermaid = [
      'flowchart LR',
      '  subgraph r0["Ingest"]',
      '    r0p0[["load_orders"]]',
      '  end',
      '  subgraph r1["Shop #34;API#34;"]',
      '    r1a0{{"Orders · 2 endpoints"}}',
      '    r1s0[("postgres")]',
      '  end',
      '  subgraph r10["Docs"]',
      '    r10n["docs"]',
      '  end',
      '  r0p0 -.-> r1a0',
      '  r1a0 -->|"orders"| r1s0',
    ].join('\n');
    expect(readableDiagram(mermaid)).toBe(
      [
        'Parts:',
        '- Airflow DAG "load_orders" in repository "Ingest"',
        '- API "Orders · 2 endpoints" in repository "Shop "API""',
        '- database or queue "postgres" in repository "Shop "API""',
        '- part "docs" in repository "Docs"',
        'Arrows:',
        '- load_orders → Orders · 2 endpoints (dashed)',
        '- Orders · 2 endpoints → postgres: orders',
        'Not connected to anything:',
        '- Docs',
      ].join('\n'),
    );
  });

  it('reads the data flow diagram', () => {
    const hub = [{ slug: 'shop', label: 'Shop' }];
    const flows = [
      { from: 'Payments', to: 'shop', data: 'refunds #1', inferred: false, repo: 'shop', file: 'overdocs.yml' },
      { from: 'shop', to: 'Payments', inferred: true, repo: 'shop', file: 'package.json' },
    ];
    expect(readableDiagram(flowDiagram(flows, hub))).toBe(
      [
        'Parts:',
        '- system outside the repositories "Payments"',
        '- repository "Shop"',
        'Arrows:',
        '- Payments → Shop: refunds #1',
        '- Shop → Payments (dashed)',
      ].join('\n'),
    );
  });
});
