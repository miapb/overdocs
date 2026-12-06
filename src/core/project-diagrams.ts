import { architectureDiagram } from './architecture.ts';
import type { RepoLink } from './cross-repo.ts';
import type { RepoFacts } from './facts.ts';
import { type Flow, flowDiagram, projectFlows } from './flows.ts';

export interface ProjectDiagrams {
  architecture: string;
  flows: Flow[];
  /** Mermaid of the flows; missing when there are none. */
  flowChart?: string;
}

/** The diagrams on a project page, shared by the page and the build that writes notes on them. */
export function projectDiagrams(
  project: { sources: string[] },
  hub: { slug: string; label: string }[],
  facts: { repos: Record<string, RepoFacts>; links: RepoLink[] },
): ProjectDiagrams {
  const withFacts = (list: { slug: string; label: string }[]) => list.map((s) => ({ slug: s.slug, label: s.label, facts: facts.repos[s.slug] }));
  const repos = withFacts(project.sources.flatMap((slug) => hub.find((s) => s.slug === slug) ?? []));
  const all = withFacts(hub);
  const flows = projectFlows(repos, facts.links, all);
  return {
    architecture: architectureDiagram(repos, facts.links),
    flows,
    ...(flows.length > 0 && { flowChart: flowDiagram(flows, hub) }),
  };
}

const SHAPES: [string, string][] = [
  ['[[', 'Airflow DAG'],
  ['{{', 'API'],
  ['[(', 'database or queue'],
  ['(', 'repository'],
  ['[', 'part'],
];
const NODE = /^\s*(\w+)(\[\[|\{\{|\[\(|\(|\[)"(.*)"/;
const SUBGRAPH = /^\s*subgraph (\w+)\["(.*)"\]/;
const EDGE = /^\s*(\w+) (-->|-\.->)(?:\|"(.*)"\|)? (\w+)\s*$/;
const decode = (s: string) => s.replace(/#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)));

/**
 * A diagram this module drew, as plain sentences: its parts with their names and every arrow by name. A small model
 * reads Mermaid ids and nesting poorly and then invents arrows, so it gets this instead.
 */
export function readableDiagram(mermaid: string): string {
  const names = new Map<string, string>();
  const parts: string[] = [];
  const arrows: string[] = [];
  const connected = new Set<string>();
  /** Top-level ids: repositories, and nodes outside any repository. */
  const top: string[] = [];
  const groupOf = new Map<string, string>();
  let groupId: string | undefined;
  let group: string | undefined;
  for (const line of mermaid.split('\n')) {
    const sub = SUBGRAPH.exec(line);
    const node = NODE.exec(line);
    const edge = EDGE.exec(line);
    if (sub) {
      groupId = sub[1]!;
      group = decode(sub[2]!);
      names.set(groupId, group);
      top.push(groupId);
    } else if (line.trim() === 'end') {
      group = groupId = undefined;
    } else if (edge) {
      const [, from, arrow, label, to] = edge;
      connected.add(from!).add(to!);
      const how = arrow === '-->' ? '' : ' (dashed)';
      arrows.push(`- ${names.get(from!) ?? from} → ${names.get(to!) ?? to}${label ? `: ${decode(label)}` : ''}${how}`);
    } else if (node) {
      const [, id, shape, label] = node;
      const name = decode(label!);
      names.set(id!, name);
      if (groupId) groupOf.set(id!, groupId);
      else top.push(id!);
      // The data flow diagram draws systems outside the hub as cylinders too, outside any repository.
      const kind = shape === '[(' && !groupId ? 'system outside the repositories' : SHAPES.find(([s]) => s === shape)![1];
      parts.push(`- ${kind} "${name}"${group ? ` in repository "${group}"` : ''}`);
    }
  }
  const linked = new Set([...connected].map((id) => groupOf.get(id) ?? id));
  const alone = top.filter((id) => !linked.has(id)).map((id) => names.get(id)!);
  return [
    'Parts:',
    ...parts,
    'Arrows:',
    ...(arrows.length ? arrows : ['- none']),
    ...(alone.length ? ['Not connected to anything:', `- ${alone.join(', ')}`] : []),
  ].join('\n');
}
