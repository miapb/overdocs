import { describe, expect, it } from 'vitest';
import { detectVariants, isIndexBase, normalizePath, pageKeyOf, routeOf } from './paths.ts';

describe('normalizePath', () => {
  it('resolves dot segments', () => {
    expect(normalizePath('docs/a/../b/./c.md')).toBe('docs/b/c.md');
  });
  it('returns null when the path leaves the repo', () => {
    expect(normalizePath('../other/x.md')).toBeNull();
  });
  it('turns backslashes into slashes', () => {
    expect(normalizePath('docs\\a.md')).toBe('docs/a.md');
  });
});

describe('detectVariants', () => {
  it('finds language suffixes when a sibling exists (auto)', () => {
    const v = detectVariants(['rapport.md', 'rapport.en.md', 'rapport.nn.md'], 'auto', 'nb');
    expect(v.get('rapport.md')).toEqual({ base: 'rapport', lang: 'nb' });
    expect(v.get('rapport.en.md')).toEqual({ base: 'rapport', lang: 'en' });
    expect(v.get('rapport.nn.md')).toEqual({ base: 'rapport', lang: 'nn' });
  });

  it('accepts region codes like zh-CN', () => {
    const v = detectVariants(['README.md', 'README.zh-CN.md'], 'auto', 'en');
    expect(v.get('README.zh-CN.md')).toEqual({ base: 'README', lang: 'zh-CN' });
  });

  it('does not treat a lone dotted name as a language in auto mode', () => {
    const v = detectVariants(['release.v2.md', 'notes.en.md'], 'auto', 'nb');
    expect(v.get('release.v2.md')).toEqual({ base: 'release.v2', lang: 'nb' });
    expect(v.get('notes.en.md')).toEqual({ base: 'notes.en', lang: 'nb' });
  });

  it('ignores suffixes that are not languages, such as file types', () => {
    const v = detectVariants(['setup.js.md', 'setup.py.md'], 'auto', 'en');
    expect(v.get('setup.js.md')).toEqual({ base: 'setup.js', lang: 'en' });
  });

  it('ignores three-letter suffixes in auto mode', () => {
    const v = detectVariants(['CHANGELOG.md', 'CHANGELOG.old.md'], 'auto', 'en');
    expect(v.get('CHANGELOG.old.md')).toEqual({ base: 'CHANGELOG.old', lang: 'en' });
  });

  it('accepts any listed code without a sibling when languages are given', () => {
    const v = detectVariants(['notes.en.md', 'notes.fr.md'], ['en', 'nb'], 'nb');
    expect(v.get('notes.en.md')).toEqual({ base: 'notes', lang: 'en' });
    expect(v.get('notes.fr.md')).toEqual({ base: 'notes.fr', lang: 'nb' });
  });
});

describe('pageKeyOf and routeOf', () => {
  it('maps README and index to their folder', () => {
    expect(pageKeyOf('README')).toBe('');
    expect(pageKeyOf('docs/README')).toBe('docs');
    expect(pageKeyOf('docs/index')).toBe('docs');
    expect(pageKeyOf('docs/readme')).toBe('docs');
    expect(pageKeyOf('docs/guide')).toBe('docs/guide');
  });
  it('knows folder pages only by their exact name', () => {
    expect(isIndexBase('docs/README')).toBe(true);
    expect(isIndexBase('docs/index')).toBe(true);
    expect(isIndexBase('docs/README.old')).toBe(false);
  });
  it('builds routes under the source slug', () => {
    expect(routeOf('shop-api', '')).toBe('/shop-api');
    expect(routeOf('shop-api', 'docs/guide')).toBe('/shop-api/docs/guide');
  });
});
