import { describe, expect, it } from 'vitest';
import { entryPoints, readExportsFrom, readPackageExports } from './exports.ts';

const repo: Record<string, string> = {
  'packages/ui/src/index.ts': [
    "export { Button, type ButtonProps } from './Button/Button.js';",
    "export * from './format.js';",
    "export * as icons from './icons/index.js';",
    "export { default as Old } from './old.js';",
    "export { Table } from './Table.js';",
  ].join('\n'),
  'packages/ui/src/Button/Button.tsx': [
    'export interface ButtonProps {',
    '  label: string;',
    '}',
    '',
    '/**',
    ' * A button with the house style. Use it for every action.',
    ' * @param props the label',
    ' */',
    'export function Button(props: ButtonProps) {',
    '  const inner = props.label;',
    '  return inner;',
    '}',
  ].join('\n'),
  'packages/ui/src/format.ts': [
    '/** Formats a date as {@link Intl.DateTimeFormat} does',
    ' * for the reader. */',
    'export const formatDate = (d: Date) => d.toISOString();',
    'const hidden = 1;',
    'export { hidden as visible };',
    "import { type Locale } from './icons/index.js';",
    'export type { Locale };',
  ].join('\n'),
  'packages/ui/src/icons/index.ts': ['export const Star = 1;', "export type Locale = 'en' | 'nb';"].join('\n'),
  'packages/ui/src/old.ts': ['/** The first button. */', 'export default function Legacy() {}'].join('\n'),
  'packages/ui/src/Table.tsx': [
    "import { type Table as Model } from './model.js';",
    "import { type Table as Other } from './other.js';",
    '/** A table. */',
    'export const Table = () => null;',
  ].join('\n'),
  'packages/model/src/index.ts': 'export type Id = string;',
};
const read = async (path: string) => repo[path];

describe('entryPoints', () => {
  it('reads exports subpaths, skipping styles and patterns, and falls back to types and main', () => {
    expect(
      entryPoints({
        exports: { '.': { types: './dist/index.d.ts', import: './dist/index.js' }, './react': './dist/react/index.js', './styles.css': './dist/s.css', './*': './dist/*.js' },
      }),
    ).toEqual([
      { entry: '.', target: './dist/index.d.ts' },
      { entry: './react', target: './dist/react/index.js' },
    ]);
    expect(entryPoints({ main: 'lib/index.js' })).toEqual([{ entry: '.', target: 'lib/index.js' }]);
    expect(entryPoints({ name: 'app' })).toEqual([]);
  });
});

describe('readPackageExports', () => {
  it('follows re-exports from the build output back to the sources and keeps the first TSDoc sentence', async () => {
    const [ui] = await readPackageExports('packages/ui/package.json', { exports: { '.': { types: './dist/index.d.ts' } } }, read);
    expect(ui!.file).toBe('packages/ui/src/index.ts');
    expect(ui!.names).toEqual([
      { name: 'Button', kind: 'function', doc: 'A button with the house style.', file: 'packages/ui/src/Button/Button.tsx', line: 9 },
      { name: 'ButtonProps', kind: 'interface', file: 'packages/ui/src/Button/Button.tsx', line: 1 },
      { name: 'formatDate', kind: 'const', doc: 'Formats a date as Intl.DateTimeFormat does for the reader.', file: 'packages/ui/src/format.ts', line: 3 },
      { name: 'icons', kind: 'namespace', file: 'packages/ui/src/icons/index.ts', line: 1 },
      { name: 'Locale', kind: 'type', file: 'packages/ui/src/icons/index.ts', line: 2 },
      { name: 'Old', kind: 'function', doc: 'The first button.', file: 'packages/ui/src/old.ts', line: 2 },
      { name: 'Table', kind: 'const', doc: 'A table.', file: 'packages/ui/src/Table.tsx', line: 4 },
      { name: 'visible', kind: 'const', file: 'packages/ui/src/format.ts', line: 4 },
    ]);
  });

  it('finds nothing when the sources are not TypeScript', async () => {
    expect(await readPackageExports('packages/js/package.json', { main: 'index.js' }, read)).toEqual([]);
  });

  it('reads a package with only a types field', async () => {
    const [model] = await readPackageExports('packages/model/package.json', { types: 'dist/index.d.ts' }, read);
    expect(model!.names.map((n) => `${n.kind} ${n.name}`)).toEqual(['type Id']);
  });
});

describe('readExportsFrom', () => {
  it('settles on re-export cycles and skips comments in export lists', async () => {
    const files: Record<string, string> = {
      'a.ts': ["export * from './b.js';", 'const a = 1;', 'export {', '  a, // the first', '};'].join('\n'),
      'b.ts': ["export * from './a.js';", 'export const b = 2;'].join('\n'),
    };
    const found = await readExportsFrom('a.ts', async (path) => files[path]);
    expect(found.map((n) => `${n.kind} ${n.name} ${n.line}`)).toEqual(['const a 2', 'const b 2']);
  });
});
