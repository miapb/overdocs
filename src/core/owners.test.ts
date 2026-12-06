import { describe, expect, it } from 'vitest';
import { frontMatterOwners, ownersOf, parseCodeOwners } from './owners.ts';

describe('CODEOWNERS', () => {
  const rules = parseCodeOwners(
    [
      '# Everything',
      '*            @org/platform',
      '/docs/       @org/writers   # anchored folder',
      'api/         @org/api',
      '*.md         @org/writers @someone',
      '/docs/legal.md',
      '[Optional section]',
    ].join('\n'),
  );

  it('lets the last matching rule win', () => {
    expect(ownersOf(rules, 'src/index.ts')).toEqual(['@org/platform']);
    expect(ownersOf(rules, 'docs/setup.md')).toEqual(['@org/writers', '@someone']);
    expect(ownersOf(rules, 'docs/img/a.png')).toEqual(['@org/writers']);
  });

  it('matches an unanchored folder at any depth', () => {
    expect(ownersOf(rules, 'services/api/server.ts')).toEqual(['@org/api']);
  });

  it('leaves a file unowned by a rule without owners', () => {
    expect(ownersOf(rules, 'docs/legal.md')).toEqual([]);
  });

  it('matches docs/* only directly in docs, reads escaped spaces and skips ! patterns', () => {
    const more = parseCodeOwners(['guides/*      @g', 'my\\ docs/    @space', '!README.md    @not'].join('\n'));
    expect(ownersOf(more, 'guides/a.md')).toEqual(['@g']);
    expect(ownersOf(more, 'guides/deep/a.md')).toEqual([]);
    expect(ownersOf(more, 'my docs/a.md')).toEqual(['@space']);
    expect(ownersOf(more, 'other.md')).toEqual([]);
  });

  it('reads owner or owners from front matter', () => {
    expect(frontMatterOwners({ owner: 'Team A' })).toEqual(['Team A']);
    expect(frontMatterOwners({ owners: ['@a', ' @b ', 3] })).toEqual(['@a', '@b']);
    expect(frontMatterOwners({})).toBeUndefined();
  });
});
