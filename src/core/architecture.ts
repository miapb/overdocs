import type { RepoLink } from './cross-repo.ts';
import type { RepoFacts } from './facts.ts';

export interface DiagramRepo {
  slug: string;
  label: string;
  facts?: RepoFacts;
}

// Images that hold data rather than run the repo's own code, drawn as a cylinder.
const STORE = /(^|\/)(postgres(ql)?|postgis|mysql|mariadb|mongo(db)?|redis|valkey|elasticsearch|opensearch|kafka|rabbitmq|minio|fuseki|graphdb|neo4j|clickhouse|cassandra|memcached|nats)\b/i;

// Mermaid reads #name; as an entity, %% at a line start as a comment and "` as markdown.
export const mermaidText = (s: string) => `"${s.replace(/\s+/g, ' ').replace(/[#"<>`]/g, (c) => `#${c.charCodeAt(0)};`)}"`;

/** Mermaid flowchart of a project: one box per repo with its APIs and services, arrows for what uses what. */
export function architectureDiagram(repos: DiagramRepo[], links: RepoLink[]): string {
  const lines = ['flowchart LR'];
  const ids = new Map(repos.map((r, i) => [r.slug, `r${i}`]));
  const producers = new Map<string, string[]>();
  const consumers: [string, string[]][] = [];

  repos.forEach((repo, i) => {
    const id = `r${i}`;
    const facts = repo.facts;
    lines.push(`  subgraph ${id}[${mermaidText(repo.label)}]`);
    const services = new Map<string, string>();
    facts?.apis.forEach((api, j) => {
      const n = api.endpoints.length;
      lines.push(`    ${id}a${j}{{${mermaidText(`${api.title} · ${n} endpoint${n === 1 ? '' : 's'}`)}}}`);
    });
    facts?.services.forEach((s, j) => {
      const sid = `${id}s${j}`;
      services.set(s.name, sid);
      const store = s.image && STORE.test(s.image);
      const label = s.image && store ? `${s.name} · ${s.image}` : s.name;
      lines.push(store ? `    ${sid}[(${mermaidText(label)})]` : `    ${sid}[${mermaidText(label)}]`);
    });
    facts?.pipelines.forEach((p, j) => {
      const pid = `${id}p${j}`;
      lines.push(`    ${pid}[[${mermaidText(p.name)}]]`);
      for (const uri of p.produces) producers.set(uri, [...(producers.get(uri) ?? []), pid]);
      consumers.push([pid, p.consumes]);
    });
    if (!facts?.apis.length && !facts?.services.length && !facts?.pipelines.length) {
      const main = facts?.packages.find((p) => !p.file.includes('/')) ?? facts?.packages[0];
      lines.push(`    ${id}n[${mermaidText(main?.name ?? repo.label)}]`);
    }
    lines.push('  end');
    for (const s of facts?.services ?? []) {
      for (const dep of s.dependsOn) {
        const to = services.get(dep);
        if (to) lines.push(`  ${services.get(s.name)} --> ${to}`);
      }
    }
  });

  // A DAG that updates a dataset triggers the DAGs that wait for it.
  const triggers = new Set<string>();
  for (const [to, uris] of consumers) {
    for (const from of uris.flatMap((u) => producers.get(u) ?? [])) {
      if (from !== to) triggers.add(`  ${from} -.-> ${to}`);
    }
  }
  lines.push(...triggers);

  const byPair = new Map<string, string[]>();
  for (const l of links) {
    const from = ids.get(l.from);
    const to = ids.get(l.to);
    if (!from || !to) continue;
    const key = `${from} ${to}`;
    const names = byPair.get(key) ?? [];
    if (!names.includes(l.name)) names.push(l.name);
    byPair.set(key, names);
  }
  for (const [key, names] of byPair) {
    const [from, to] = key.split(' ');
    const label = names.length > 2 ? `${names.slice(0, 2).join(', ')} +${names.length - 2}` : names.join(', ');
    lines.push(`  ${from} -->|${mermaidText(label)}| ${to}`);
  }
  return lines.join('\n');
}
