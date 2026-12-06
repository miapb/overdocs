import type { RepoFacts } from './facts.ts';

export interface RepoLink {
  /** Slug of the repo that depends on the other. */
  from: string;
  to: string;
  /** The package it depends on. */
  name: string;
  /** The file in `from` that declares the dependency. */
  file: string;
}

// Python treats -, _ and . alike and ignores case (PEP 503); npm names are lowercase already.
const normal = (ecosystem: string, name: string) =>
  `${ecosystem}:${ecosystem === 'python' ? name.toLowerCase().replace(/[-_.]+/g, '-') : name}`;

/** One repo depends on a package that another repo in the hub publishes. */
export function crossRepoLinks(facts: Record<string, RepoFacts>): RepoLink[] {
  // A name that more than one repo uses (often an app called "web" or "api") says nothing about which one is meant.
  const owner = new Map<string, string | null>();
  for (const [slug, f] of Object.entries(facts)) {
    for (const p of f.packages) {
      if (p.private) continue;
      const key = normal(p.ecosystem, p.name);
      owner.set(key, owner.has(key) && owner.get(key) !== slug ? null : slug);
    }
  }
  const links: RepoLink[] = [];
  for (const [slug, f] of Object.entries(facts)) {
    for (const p of f.packages) {
      for (const dep of p.dependencies) {
        const to = owner.get(normal(p.ecosystem, dep));
        if (!to || to === slug) continue;
        links.push({ from: slug, to, name: dep, file: p.file });
      }
    }
  }
  return links;
}
