export interface VariantInfo {
  /** Path without `.md` and without the language suffix. */
  base: string;
  lang: string;
}

const AUTO_LANG = /^[a-z]{2}(?:-[A-Z]{2}|-[A-Z][a-z]{3})?$/;
const languageNames = new Intl.DisplayNames(['en'], { type: 'language', fallback: 'none' });

function isKnownLanguage(code: string): boolean {
  try {
    return AUTO_LANG.test(code) && languageNames.of(code) !== undefined;
  } catch {
    return false;
  }
}
const SUFFIXED = /^(.*)\.([^./]+)\.md$/i;

export function normalizePath(path: string): string | null {
  const out: string[] = [];
  for (const part of path.replace(/\\/g, '/').split('/')) {
    if (part === '' || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
    } else out.push(part);
  }
  return out.join('/');
}

export function stripMd(path: string): string {
  return path.replace(/\.md$/i, '');
}

export function detectVariants(
  paths: string[],
  languages: 'auto' | string[],
  defaultLang: string,
): Map<string, VariantInfo> {
  const plain = new Set(paths.map(stripMd));
  const suffixedBases = new Map<string, number>();
  for (const p of paths) {
    const m = SUFFIXED.exec(p);
    if (m) suffixedBases.set(m[1]!, (suffixedBases.get(m[1]!) ?? 0) + 1);
  }

  const result = new Map<string, VariantInfo>();
  for (const p of paths) {
    const m = SUFFIXED.exec(p);
    let info: VariantInfo = { base: stripMd(p), lang: defaultLang };
    if (m) {
      const [, base, code] = m as unknown as [string, string, string];
      const isLang =
        languages === 'auto'
          ? isKnownLanguage(code) && (plain.has(base) || (suffixedBases.get(base) ?? 0) > 1)
          : languages.includes(code);
      if (isLang) info = { base, lang: code };
    }
    result.set(p, info);
  }
  return result;
}

const INDEX_NAMES = /^(readme|index)$/i;

export function pageKeyOf(base: string): string {
  const parts = base.split('/');
  if (INDEX_NAMES.test(parts[parts.length - 1]!)) parts.pop();
  return parts.join('/');
}

export function routeOf(slug: string, key: string): string {
  return key ? `/${slug}/${key}` : `/${slug}`;
}

/** True for README or index, given the path without `.md` and language suffix. */
export function isIndexBase(base: string): boolean {
  return INDEX_NAMES.test(base.split('/').pop()!);
}
