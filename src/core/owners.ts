import picomatch from 'picomatch';
import type { SiteData, SourceFile } from './types.ts';

/** Where GitHub and GitLab look for CODEOWNERS; the first one found is used. */
export const CODEOWNERS_FILES = ['.github/CODEOWNERS', 'CODEOWNERS', 'docs/CODEOWNERS', '.gitlab/CODEOWNERS'];

export interface OwnerRule {
  matches: (path: string) => boolean;
  owners: string[];
}

// CODEOWNERS patterns follow .gitignore: a leading or inner slash anchors the pattern at the repo root, a pattern
// without one matches at any depth, and a pattern that names a folder covers everything in it. Unlike .gitignore,
// GitHub's docs/* covers only the files directly in docs.
function globsOf(pattern: string): string[] {
  const anchored = pattern.startsWith('/') || pattern.slice(0, -1).includes('/');
  let glob = pattern.replace(/^\//, '');
  if (!anchored) glob = `**/${glob}`;
  if (glob.endsWith('/')) return [`${glob}**`];
  if (glob.endsWith('/*')) return [glob];
  return [glob, `${glob}/**`];
}

export function parseCodeOwners(text: string): OwnerRule[] {
  return text.split(/\r?\n/).flatMap((line) => {
    const [escaped, ...owners] = line.replace(/(^|\s)#.*/, '').trim().split(/(?<!\\)\s+/);
    // GitLab section headers such as [Docs] are not rules, and GitHub skips ! patterns.
    if (!escaped || /^\^?\[|^!/.test(escaped)) return [];
    const pattern = escaped.replace(/\\(\s)/g, '$1');
    return [{ matches: picomatch(globsOf(pattern), { dot: true }), owners }];
  });
}

/** The owners of a repo file: the last rule that matches wins, and a rule without owners leaves the file unowned. */
export function ownersOf(rules: OwnerRule[], path: string): string[] {
  for (let i = rules.length - 1; i >= 0; i--) if (rules[i]!.matches(path)) return rules[i]!.owners;
  return [];
}

/** Gives each page without owners in front matter the CODEOWNERS owners of its file. */
export function addCodeOwners(site: SiteData, codeFiles: Record<string, SourceFile[]>): void {
  for (const source of site.sources) {
    const file = CODEOWNERS_FILES.map((p) => codeFiles[source.slug]?.find((f) => f.path === p)).find(Boolean);
    if (!file) continue;
    const rules = parseCodeOwners(file.content);
    for (const page of Object.values(site.pages)) {
      if (page.source !== source.slug || page.owners) continue;
      const owners = ownersOf(rules, Object.values(page.variants)[0]!.file);
      if (owners.length) page.owners = owners;
    }
  }
}

/** owner or owners in front matter: one name or a list. */
export function frontMatterOwners(fm: Record<string, unknown>): string[] | undefined {
  const value = fm.owners ?? fm.owner;
  const list = (Array.isArray(value) ? value : [value]).filter((v): v is string => typeof v === 'string' && v.trim() !== '');
  return list.length ? list.map((v) => v.trim()) : undefined;
}
