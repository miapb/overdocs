// What an npm package exports, read from its TypeScript sources without compiling them: the entry files that
// package.json names, followed through their re-exports, with the first sentence of each name's TSDoc comment.

import type { PackageFact } from './facts.ts';
import type { SourceFile } from './types.ts';

export type ExportKind = 'function' | 'class' | 'const' | 'interface' | 'type' | 'enum' | 'namespace' | 'unknown';

export interface ExportFact {
  name: string;
  kind: ExportKind;
  /** First sentence of the TSDoc comment. */
  doc?: string;
  /** Repo path of the declaration, when it was found. */
  file?: string;
  line?: number;
}

export interface PackageExports {
  /** Subpath from package.json exports: "." or e.g. "./react". */
  entry: string;
  file: string;
  names: ExportFact[];
}

/** Reads a repo file as text; undefined when there is no such file. */
export type ReadText = (path: string) => Promise<string | undefined>;

export const MAX_EXPORT_FILES = 150;

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);

const VALUE_KINDS: Record<string, ExportKind> = {
  function: 'function',
  'function*': 'function',
  class: 'class',
  'abstract class': 'class',
  const: 'const',
  let: 'const',
  var: 'const',
  interface: 'interface',
  type: 'type',
  enum: 'enum',
  'const enum': 'enum',
  namespace: 'namespace',
};

// Build output points back to the sources: dist/foo/index.d.ts → src/foo/index.ts or .tsx.
function sourceCandidates(target: string): string[] {
  const path = target.replace(/^\.\//, '');
  const stem = path.replace(/(\.d)?\.(m|c)?(t|j)sx?$/, '');
  const stems = [stem, stem.replace(/^(dist|lib|build|esm|cjs|types)\//, 'src/')];
  return [...new Set(stems.flatMap((s) => [`${s}.ts`, `${s}.tsx`, `${s}.mts`]))];
}

function entryTarget(value: unknown): string | undefined {
  if (typeof value === 'string') return value;
  if (!isObj(value)) return undefined;
  for (const key of ['types', 'import', 'default', 'require', 'node']) {
    const found = entryTarget(value[key]);
    if (found) return found;
  }
  return undefined;
}

/** The package's public entry points as package.json declares them, by subpath. */
export function entryPoints(pkg: Obj): { entry: string; target: string }[] {
  const { exports } = pkg;
  if (typeof exports === 'string') return [{ entry: '.', target: exports }];
  if (isObj(exports)) {
    const subpaths = Object.keys(exports).some((k) => k.startsWith('.')) ? Object.entries(exports) : [['.', exports] as const];
    return subpaths.flatMap(([entry, value]) => {
      const target = entryTarget(value);
      return target && !entry.includes('*') && /\.(m|c)?(t|j)sx?$/.test(target) ? [{ entry, target }] : [];
    });
  }
  const target = [pkg.types, pkg.typings, pkg.module, pkg.main].find((v): v is string => typeof v === 'string');
  return target ? [{ entry: '.', target }] : [];
}

const join = (dir: string, rel: string) => {
  const parts = dir ? dir.split('/') : [];
  for (const p of rel.split('/')) {
    if (p === '..') parts.pop();
    else if (p !== '.' && p !== '') parts.push(p);
  }
  return parts.join('/');
};
const dirOf = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

function moduleCandidates(from: string, specifier: string): string[] {
  const base = join(dirOf(from), specifier);
  const stem = base.replace(/\.(m|c)?(t|j)sx?$/, '');
  return [`${stem}.ts`, `${stem}.tsx`, `${stem}.mts`, `${stem}.d.ts`, `${stem}/index.ts`, `${stem}/index.tsx`];
}

function firstSentence(comment: string): string | undefined {
  const lines = comment.split('\n').map((l) => l.replace(/^\s*\*?\s?/, ''));
  const tags = lines.findIndex((l) => l.trimStart().startsWith('@'));
  const text = (tags >= 0 ? lines.slice(0, tags) : lines)
    .join(' ')
    .replace(/\{@link\s+([^}|\s]+)[^}]*\}/g, '$1')
    .replace(/\s+/g, ' ')
    .trim();
  if (!text) return undefined;
  const end = text.search(/[.!?](\s|$)/);
  const sentence = end >= 0 ? text.slice(0, end + 1) : text;
  return sentence.length > 200 ? `${sentence.slice(0, 199)}…` : sentence;
}

interface Declaration {
  kind: ExportKind;
  doc?: string;
  line: number;
  exported: boolean;
}

const DECLARATION =
  /(?:\/\*\*((?:[^*]|\*(?!\/))*)\*\/\s*)?^[ \t]*(export[ \t]+)?(default[ \t]+)?(?:declare[ \t]+)?(?:async[ \t]+)?(function\*?|abstract[ \t]+class|class|const[ \t]+enum|const|let|var|interface|type|enum|namespace)[ \t]+([A-Za-z_$][\w$]*)/gm;
const EXPORT_LIST = /^[ \t]*export[ \t]+(?:type[ \t]+)?\{([^}]*)\}(?:[ \t]*from[ \t]*['"]([^'"]+)['"])?/gm;
const EXPORT_STAR = /^[ \t]*export[ \t]+(?:type[ \t]+)?\*(?:[ \t]+as[ \t]+([A-Za-z_$][\w$]*))?[ \t]+from[ \t]*['"]([^'"]+)['"]/gm;

const IMPORT_LIST = /^[ \t]*import[ \t]+(?:type[ \t]+)?\{([^}]*)\}[ \t]*from[ \t]*['"]([^'"]+)['"]/gm;
const EXPORT_DEFAULT = /^[ \t]*export[ \t]+default[ \t]+([A-Za-z_$][\w$]*)[ \t]*;?[ \t]*$/m;

/** Declarations by name, and the name the file exports as default. */
function declarations(text: string): { byName: Map<string, Declaration>; defaultName?: string } {
  const byName = new Map<string, Declaration>();
  let defaultName = EXPORT_DEFAULT.exec(text)?.[1];
  // Matches come in order, so lines are counted from the previous match rather than from the start.
  let line = 1;
  let counted = 0;
  const lineAt = (index: number) => {
    for (let i = text.indexOf('\n', counted); i !== -1 && i < index; i = text.indexOf('\n', i + 1)) line++;
    counted = Math.max(counted, index);
    return line;
  };
  for (const m of text.matchAll(DECLARATION)) {
    const [, doc, exported, isDefault, keyword, name] = m;
    // "type X as Y" in an import list is no type alias.
    if (keyword === 'type' && !/^\s*[<=]/.test(text.slice(m.index! + m[0].length))) continue;
    // A local name can come before the exported declaration of the same name, as in an import.
    const seen = byName.get(name!);
    if (seen && (seen.exported || !exported)) continue;
    const kind = VALUE_KINDS[keyword!.replace(/\s+/g, ' ')] ?? 'unknown';
    const at = m.index! + m[0].lastIndexOf(keyword!);
    byName.set(name!, { kind, line: lineAt(at), exported: Boolean(exported && !isDefault), ...(doc && { doc: firstSentence(doc) }) });
    if (exported && isDefault) defaultName = name;
  }
  return { byName, defaultName };
}

const names = (list: string) =>
  list
    .replace(/\/\*[\s\S]*?\*\/|\/\/.*/g, '')
    .split(',')
    .map((part) => part.trim().replace(/^type\s+/, ''))
    .filter(Boolean)
    .map((part) => {
      const [local, , alias] = part.split(/\s+/);
      return { local: local!, exported: alias ?? local! };
    });

/** Exported names of one file and the files it re-exports from, at most MAX_EXPORT_FILES files in all. */
export async function readExportsFrom(file: string, read: ReadText): Promise<ExportFact[]> {
  const memo = new Map<string, Promise<Map<string, ExportFact>>>();
  // Files still being read; awaiting one of them again means a re-export cycle, which would never settle.
  const reading = new Set<string>();
  let budget = MAX_EXPORT_FILES;

  const resolve = async (from: string, specifier: string): Promise<{ path: string; text: string } | undefined> => {
    if (!specifier.startsWith('.')) return undefined;
    for (const path of moduleCandidates(from, specifier)) {
      const text = await read(path);
      if (text !== undefined) return { path, text };
    }
    return undefined;
  };

  const exportsOf = (path: string, text: string): Promise<Map<string, ExportFact>> => {
    if (reading.has(path)) return Promise.resolve(new Map());
    const cached = memo.get(path);
    if (cached) return cached;
    reading.add(path);
    const done = (async () => {
      const out = new Map<string, ExportFact>();
      if (budget-- <= 0) return out;
      const { byName: decls, defaultName } = declarations(text);
      const fact = (name: string, d?: Declaration): ExportFact =>
        d ? { name, kind: d.kind, file: path, line: d.line, ...(d.doc && { doc: d.doc }) } : { name, kind: 'unknown' };
      for (const [name, d] of decls) if (d.exported) out.set(name, fact(name, d));
      // Kept under "default" for "export { default as X }" elsewhere; left out of the final list.
      if (defaultName) out.set('default', fact(defaultName, decls.get(defaultName)));
      const from = async (specifier: string) => {
        const target = await resolve(path, specifier);
        return target ? exportsOf(target.path, target.text) : new Map<string, ExportFact>();
      };
      // Imported names that the file exports again in a list of its own.
      const imported = new Map<string, { name: string; specifier: string }>();
      for (const [, list, specifier] of text.matchAll(IMPORT_LIST)) {
        for (const { local, exported } of names(list!)) imported.set(exported, { name: local, specifier: specifier! });
      }
      for (const m of text.matchAll(EXPORT_LIST)) {
        const [, list, specifier] = m;
        const source = specifier ? await from(specifier) : undefined;
        for (const { local, exported } of names(list!)) {
          const via = !source && !decls.has(local) ? imported.get(local) : undefined;
          const found = via
            ? (await from(via.specifier)).get(via.name)
            : source
              ? source.get(local)
              : decls.has(local)
                ? fact(local, decls.get(local))
                : undefined;
          out.set(exported, found ? { ...found, name: exported } : { name: exported, kind: 'unknown' });
        }
      }
      for (const m of text.matchAll(EXPORT_STAR)) {
        const [, namespace, specifier] = m;
        const target = await resolve(path, specifier!);
        if (namespace) {
          out.set(namespace, { name: namespace, kind: 'namespace', ...(target && { file: target.path, line: 1 }) });
          continue;
        }
        if (!target) continue;
        for (const [name, f] of await exportsOf(target.path, target.text)) if (name !== 'default' && !out.has(name)) out.set(name, f);
      }
      return out;
    })().finally(() => reading.delete(path));
    memo.set(path, done);
    return done;
  };

  const text = await read(file);
  if (text === undefined) return [];
  return [...(await exportsOf(file, text))]
    .flatMap(([name, f]) => (name === 'default' ? [] : [f]))
    .sort((a, b) => a.name.localeCompare(b.name));
}

/** Adds what they export to the repo's npm packages; a package.json that does not parse was warned about already. */
export async function addPackageExports(packages: PackageFact[], codeFiles: SourceFile[], read: ReadText): Promise<void> {
  const contents = new Map(codeFiles.map((f) => [f.path, f.content]));
  for (const p of packages) {
    if (p.ecosystem !== 'npm') continue;
    let pkg: unknown;
    try {
      pkg = JSON.parse(contents.get(p.file) ?? '');
    } catch {
      continue;
    }
    if (!isObj(pkg)) continue;
    const found = await readPackageExports(p.file, pkg, read);
    if (found.length) p.exports = found;
  }
}

/** What each entry point of the package at `pkgFile` exports, for packages whose sources are TypeScript. */
export async function readPackageExports(pkgFile: string, pkg: Obj, read: ReadText): Promise<PackageExports[]> {
  const dir = dirOf(pkgFile);
  const result: PackageExports[] = [];
  for (const { entry, target } of entryPoints(pkg)) {
    for (const candidate of sourceCandidates(target)) {
      const file = join(dir, candidate);
      if ((await read(file)) === undefined) continue;
      const found = await readExportsFrom(file, read);
      if (found.length) result.push({ entry, file, names: found });
      break;
    }
  }
  return result;
}
