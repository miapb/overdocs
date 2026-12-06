import { describe, expect, it } from 'vitest';
import { DEFAULT_EXCLUDE, DEFAULT_INCLUDE } from './config.ts';
import { fileMatcher } from './select.ts';

const selectFiles = (paths: string[], include: string[], exclude: string[]) =>
  paths.filter(fileMatcher(include, exclude)).sort();

describe('fileMatcher', () => {
  const paths = [
    'README.md',
    'README.zh-CN.md',
    'CHANGELOG.md',
    'docs/guide.md',
    'docs/img/a.png',
    'src/README.md',
    'src/main.ts',
    'notes.md',
    'node_modules/pkg/README.md',
    '.github/README.md',
    'packages/x/CLAUDE.md',
    'Docs/Upper.md',
  ];

  it('matches the default include and exclude patterns like the folder walker', () => {
    expect(selectFiles(paths, DEFAULT_INCLUDE, DEFAULT_EXCLUDE)).toEqual([
      'CHANGELOG.md',
      'Docs/Upper.md',
      'README.md',
      'README.zh-CN.md',
      'docs/guide.md',
      'src/README.md',
    ]);
  });

  it('skips dot folders even when a pattern would match', () => {
    expect(selectFiles(paths, ['**/*.md'], [])).not.toContain('.github/README.md');
  });
});
