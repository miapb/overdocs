import { mermaidText as text } from './architecture.ts';
import type { RepoLink } from './cross-repo.ts';
import type { RepoFacts } from './facts.ts';

export interface FlowRepo {
  slug: string;
  label: string;
  facts?: RepoFacts;
}

export interface Flow {
  /** A repo slug, or the name of a system outside the hub. */
  from: string;
  to: string;
  data?: string;
  how?: string;
  /** Guessed from the code facts rather than declared. */
  inferred: boolean;
  /** The repo and file the flow comes from. */
  repo: string;
  file: string;
}

// A package named like this is usually how one repo calls another repo's API; whole words only, so not "capital".
const CLIENT = /(^|[^a-z\d])(client|sdk|api)([^a-z\d]|$)/i;

/**
 * Data flows between the given repos and the systems they name: declared in each repo's overdocs.yml,
 * plus "calls its API" for a repo that uses another repo's client package, unless that pair is declared.
 */
export function projectFlows(repos: FlowRepo[], links: RepoLink[], hub: FlowRepo[] = repos): Flow[] {
  const bySlug = new Map(hub.map((r) => [r.slug, r]));
  const byName = new Map(hub.flatMap((r) => [[r.slug.toLowerCase(), r.slug] as const, [r.label.toLowerCase(), r.slug] as const]));
  // Other systems also match case-insensitively, keeping the first spelling seen.
  const resolve = (name: string) => {
    const key = name.toLowerCase();
    if (!byName.has(key)) byName.set(key, name);
    return byName.get(key)!;
  };

  const flows: Flow[] = [];
  const seen = new Set<string>();
  const add = (flow: Flow) => {
    const key = `${flow.from}|${flow.to}|${(flow.data ?? '').toLowerCase()}`;
    if (seen.has(key)) return;
    seen.add(key);
    flows.push(flow);
  };

  for (const repo of repos) {
    for (const f of repo.facts?.flows ?? []) {
      const other = resolve(f.other);
      const [from, to] = f.direction === 'reads' ? [other, repo.slug] : [repo.slug, other];
      add({ from, to, data: f.data, how: f.how, inferred: false, repo: repo.slug, file: f.file });
    }
  }

  // Airflow datasets: a DAG that updates one feeds every DAG that waits for it, across repos too.
  const inProject = new Set(repos.map((r) => r.slug));
  const ends = new Map<string, { producers: [string, string][]; consumers: [string, string][] }>();
  for (const r of hub) {
    for (const p of r.facts?.pipelines ?? []) {
      for (const [list, uris] of [['producers', p.produces], ['consumers', p.consumes]] as const) {
        for (const uri of uris) {
          const e = ends.get(uri) ?? { producers: [], consumers: [] };
          e[list].push([r.slug, p.file]);
          ends.set(uri, e);
        }
      }
    }
  }
  for (const [uri, { producers, consumers }] of ends) {
    const data = uri.replace(/^[a-z][\w+.-]*:\/\//i, '');
    const emit = (from: string, to: string, repo: string, file: string) => {
      if (from !== to && (inProject.has(from) || inProject.has(to))) {
        add({ from, to, data, how: 'Airflow dataset', inferred: false, repo, file });
      }
    };
    for (const [to, file] of consumers) {
      if (producers.length === 0) emit(data, to, to, file);
      for (const [from] of producers) emit(from, to, to, file);
    }
    if (consumers.length === 0) for (const [from, file] of producers) emit(from, data, from, file);
  }

  const declared = new Set(flows.flatMap((f) => [`${f.from}|${f.to}`, `${f.to}|${f.from}`]));
  for (const l of links) {
    if (!inProject.has(l.from) || !inProject.has(l.to) || !CLIENT.test(l.name)) continue;
    const apis = bySlug.get(l.to)?.facts?.apis ?? [];
    if (apis.length === 0 || declared.has(`${l.to}|${l.from}`)) continue;
    add({
      from: l.to,
      to: l.from,
      data: apis.map((a) => a.title).join(', '),
      how: `calls its API through ${l.name}`,
      inferred: true,
      repo: l.from,
      file: l.file,
    });
  }
  return flows;
}

/** Mermaid flowchart of the flows; inferred ones are dashed. */
export function flowDiagram(flows: Flow[], hub: FlowRepo[]): string {
  const bySlug = new Map(hub.map((r) => [r.slug, r]));
  const ids = new Map<string, string>();
  const lines = ['flowchart LR'];
  const node = (name: string) => {
    let id = ids.get(name);
    if (id) return id;
    id = `n${ids.size}`;
    ids.set(name, id);
    const repo = bySlug.get(name);
    lines.push(repo ? `  ${id}(${text(repo.label)})` : `  ${id}[(${text(name)})]`);
    return id;
  };
  for (const f of flows) {
    const from = node(f.from);
    const to = node(f.to);
    const arrow = f.inferred ? '-.->' : '-->';
    // A dataset drawn as its own node needs no label repeating its name.
    const label = f.data && f.data !== f.from && f.data !== f.to ? f.data : undefined;
    lines.push(label ? `  ${from} ${arrow}|${text(label)}| ${to}` : `  ${from} ${arrow} ${to}`);
  }
  return lines.join('\n');
}
