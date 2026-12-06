import { describe, expect, it } from 'vitest';
import { changesFrom, parseGitLog } from './changes.ts';
import type { SiteData } from './types.ts';

const site = {
  sources: [
    { slug: 'api', repoUrl: 'https://github.com/org/api', files: { 'README.md': '/api', 'docs/setup.md': '/api/docs/setup' } },
    { slug: 'web', files: { 'README.md': '/web' } },
  ],
} as unknown as SiteData;

const hash = (n: number) => String(n).repeat(40);

describe('changesFrom', () => {
  it('keeps commits that touch pages, newest first, with links and last-updated dates', () => {
    const result = changesFrom(
      site,
      {
        api: [
          { hash: hash(1), date: '2026-12-03T10:00:00.000Z', subject: 'Setup docs', files: ['docs/setup.md', 'src/x.ts'] },
          { hash: hash(2), date: '2026-12-02T10:00:00.000Z', subject: 'Code only', files: ['src/x.ts'] },
          { hash: hash(3), date: '2026-11-01T10:00:00.000Z', subject: 'Too old', files: ['README.md'] },
          { hash: hash(5), date: '2026-12-01T09:00:00.000Z', subject: 'Readme', files: ['README.md', 'docs/setup.md'] },
        ],
        web: [{ hash: hash(4), date: '2026-12-04T08:00:00.000Z', subject: 'From GitHub' }],
      },
      '2026-11-15T00:00:00.000Z',
    );
    expect(result.changes.map((c) => c.subject)).toEqual(['From GitHub', 'Setup docs', 'Readme']);
    expect(result.changes[1]).toMatchObject({ url: `https://github.com/org/api/commit/${hash(1)}`, pages: ['/api/docs/setup'], filesKnown: true });
    expect(result.changes[0]).toMatchObject({ pages: [], filesKnown: false });
    expect(result.changes[0]?.url).toBeUndefined();
    expect(result.updated).toEqual({ '/api/docs/setup': '2026-12-03T10:00:00.000Z', '/api': '2026-12-01T09:00:00.000Z' });
  });

  it('dates each page by the last change of its files, however old', () => {
    const result = changesFrom(site, {}, '2026-11-15T00:00:00.000Z', {
      api: { 'README.md': '2024-01-02T00:00:00.000Z', 'docs/setup.md': '2025-06-01T00:00:00.000Z', 'src/x.ts': '2026-01-01T00:00:00.000Z' },
    });
    expect(result.lastChanged).toEqual({ '/api': '2024-01-02T00:00:00.000Z', '/api/docs/setup': '2025-06-01T00:00:00.000Z' });
  });
});

describe('parseGitLog', () => {
  const text = `\x1e${hash(1)}\x1f${hash(2)}\x1f2026-12-03T11:00:00+01:00\x1fFix: a | b\n\ndocs/a.md\nREADME.md\n\x1e${hash(2)}\x1f\x1f2026-12-02T10:00:00Z\x1fFirst\n\nREADME.md\n`;

  it('reads records, fields and file lines', () => {
    expect(parseGitLog(text)).toEqual([
      { hash: hash(1), date: '2026-12-03T10:00:00.000Z', subject: 'Fix: a | b', files: ['docs/a.md', 'README.md'] },
      { hash: hash(2), date: '2026-12-02T10:00:00.000Z', subject: 'First', files: ['README.md'] },
    ]);
  });

  it('leaves out the cut-off commit of a shallow clone', () => {
    expect(parseGitLog(text, true).map((c) => c.subject)).toEqual(['Fix: a | b']);
  });
});
