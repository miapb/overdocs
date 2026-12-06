import { parse as parseToml } from 'smol-toml';
import { parse as parseYaml } from 'yaml';
import { type PipelineFact, readAirflow } from './airflow.ts';
import type { PackageExports } from './exports.ts';
import type { BuildWarning, SourceFile } from './types.ts';

// Facts a repo declares in its standard files, read without running anything. Every fact keeps
// the file it came from, so the page can link back to it.

export interface PackageFact {
  ecosystem: 'npm' | 'python';
  name: string;
  file: string;
  version?: string;
  description?: string;
  private?: boolean;
  scripts: string[];
  dependencies: string[];
  /** Names each entry point exports, for npm packages with TypeScript sources. */
  exports?: PackageExports[];
}

export interface ApiFact {
  title: string;
  file: string;
  version?: string;
  endpoints: { method: string; path: string; summary?: string }[];
}

export interface ServiceFact {
  name: string;
  file: string;
  image?: string;
  ports: string[];
  dependsOn: string[];
}

export interface WorkflowFact {
  name: string;
  file: string;
  triggers: string[];
  jobs: string[];
}

/** Data this repo reads from or writes to another system, as the repo declares it in overdocs.yml. */
export interface FlowFact {
  direction: 'reads' | 'writes';
  /** The other end: a repo slug or label in the hub, or any system name. */
  other: string;
  data?: string;
  how?: string;
  file: string;
}

export interface RepoFacts {
  packages: PackageFact[];
  apis: ApiFact[];
  services: ServiceFact[];
  workflows: WorkflowFact[];
  flows: FlowFact[];
  pipelines: PipelineFact[];
}

type Obj = Record<string, unknown>;

const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v.trim() : undefined);
const keys = (v: unknown): string[] => (isObj(v) ? Object.keys(v) : []);
const baseName = (path: string) => path.split('/').pop()!;
// Merge keys (<<: *anchor) are common in compose files and off by default in YAML 1.2.
const yaml = (content: string): unknown => parseYaml(content, { merge: true });

function readNpm(file: SourceFile, facts: RepoFacts): void {
  const pkg: unknown = JSON.parse(file.content);
  if (!isObj(pkg)) return;
  facts.packages.push({
    ecosystem: 'npm',
    name: str(pkg.name) ?? file.path,
    file: file.path,
    version: str(pkg.version),
    description: str(pkg.description),
    private: pkg.private === true || undefined,
    scripts: keys(pkg.scripts),
    dependencies: [...new Set([...keys(pkg.dependencies), ...keys(pkg.peerDependencies), ...keys(pkg.devDependencies)])],
  });
}

// "requests>=2; python_version<'3.12'" → "requests"
const requirementName = (spec: string) => /^\s*([A-Za-z0-9][A-Za-z0-9._-]*)/.exec(spec)?.[1];

function readPython(file: SourceFile, facts: RepoFacts): void {
  const doc = parseToml(file.content) as Obj;
  const project = isObj(doc.project) ? doc.project : {};
  const tool = isObj(doc.tool) ? doc.tool : {};
  const poetry = isObj(tool.poetry) ? tool.poetry : {};
  const poetryGroups = isObj(poetry.group) ? Object.values(poetry.group).map((g) => (isObj(g) ? g.dependencies : undefined)) : [];
  const poetryDeps = [poetry.dependencies, poetry['dev-dependencies'], ...poetryGroups].flatMap(keys);
  const name = str(project.name) ?? str(poetry.name);
  if (!name) return;
  const optional = isObj(project['optional-dependencies']) ? Object.values(project['optional-dependencies']).filter(Array.isArray).flat() : [];
  const groups = isObj(doc['dependency-groups']) ? Object.values(doc['dependency-groups']).filter(Array.isArray).flat() : [];
  const specs = [...(Array.isArray(project.dependencies) ? project.dependencies : []), ...optional, ...groups].filter(
    (s): s is string => typeof s === 'string',
  );
  facts.packages.push({
    ecosystem: 'python',
    name,
    file: file.path,
    version: str(project.version) ?? str(poetry.version),
    description: str(project.description) ?? str(poetry.description),
    scripts: [...keys(project.scripts), ...keys(poetry.scripts)],
    dependencies: [
      ...new Set([...specs.flatMap((s) => requirementName(s) ?? []), ...poetryDeps.filter((d) => d !== 'python')]),
    ],
  });
}

const METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];

function readOpenApi(file: SourceFile, facts: RepoFacts): void {
  const doc: unknown = file.path.endsWith('.json') ? JSON.parse(file.content) : yaml(file.content);
  if (!isObj(doc) || !(doc.openapi || doc.swagger) || !isObj(doc.paths)) return;
  const info = isObj(doc.info) ? doc.info : {};
  const endpoints = Object.entries(doc.paths).flatMap(([path, item]) =>
    METHODS.filter((m) => isObj(item) && isObj(item[m])).map((m) => {
      const op = (item as Obj)[m] as Obj;
      return { method: m.toUpperCase(), path, ...(str(op.summary) && { summary: str(op.summary) }) };
    }),
  );
  facts.apis.push({ title: str(info.title) ?? file.path, file: file.path, version: str(info.version), endpoints });
}

function readCompose(file: SourceFile, facts: RepoFacts): void {
  const doc = yaml(file.content);
  if (!isObj(doc) || !isObj(doc.services)) return;
  for (const [name, service] of Object.entries(doc.services)) {
    if (!isObj(service)) continue;
    const ports = Array.isArray(service.ports) ? service.ports.map((p) => (isObj(p) ? [p.published, p.target].filter((v) => v != null).join(':') : String(p))) : [];
    const dependsOn = Array.isArray(service.depends_on) ? service.depends_on.map(String) : keys(service.depends_on);
    facts.services.push({ name, file: file.path, image: str(service.image), ports, dependsOn });
  }
}

function readWorkflow(file: SourceFile, facts: RepoFacts): void {
  const doc = yaml(file.content);
  if (!isObj(doc)) return;
  const on = doc.on;
  const triggers = typeof on === 'string' ? [on] : Array.isArray(on) ? on.map(String) : keys(on);
  facts.workflows.push({ name: str(doc.name) ?? baseName(file.path), file: file.path, triggers, jobs: keys(doc.jobs) });
}

function readFlows(file: SourceFile, facts: RepoFacts): void {
  const doc = yaml(file.content);
  if (!isObj(doc)) return;
  for (const direction of ['reads', 'writes'] as const) {
    const list: unknown = doc[direction];
    if (!Array.isArray(list)) continue;
    for (const item of list) {
      const flow = typeof item === 'string' ? { [direction === 'reads' ? 'from' : 'to']: item } : item;
      if (!isObj(flow)) continue;
      const other = str(direction === 'reads' ? flow.from : flow.to);
      if (!other) continue;
      facts.flows.push({ direction, other, data: str(flow.data), how: str(flow.how), file: file.path });
    }
  }
}

function readerFor(path: string): ((file: SourceFile, facts: RepoFacts) => void) | undefined {
  const name = baseName(path).toLowerCase();
  if (name === 'package.json') return readNpm;
  if (name === 'pyproject.toml') return readPython;
  if (/^overdocs\.ya?ml$/.test(path)) return readFlows;
  if (path.startsWith('.github/workflows/')) return readWorkflow;
  if (/^(docker-)?compose/.test(name)) return readCompose;
  if (/openapi|swagger/.test(name)) return readOpenApi;
  if (name.endsWith('.py')) return (file, facts) => facts.pipelines.push(...readAirflow(file));
  return undefined;
}

const dirName = (path: string) => (path.includes('/') ? path.slice(0, path.lastIndexOf('/')) : '');

// requirements*.txt in one folder make one Python package, unless a pyproject.toml there already describes it.
function readRequirements(source: string, files: SourceFile[], facts: RepoFacts): void {
  const pyprojects = new Set(facts.packages.filter((p) => p.ecosystem === 'python').map((p) => dirName(p.file)));
  const byDir = new Map<string, SourceFile[]>();
  for (const f of files) {
    if (!/^requirements[\w.-]*\.txt$/i.test(baseName(f.path)) || pyprojects.has(dirName(f.path))) continue;
    byDir.set(dirName(f.path), [...(byDir.get(dirName(f.path)) ?? []), f]);
  }
  for (const [dir, list] of byDir) {
    const deps = list.flatMap((f) =>
      f.content.split('\n').flatMap((line) => {
        const spec = line.replace(/#.*/, '').trim();
        // Options (-r, -e, --hash) and bare URLs name no package.
        return spec && !spec.startsWith('-') && !/^[\w+.-]+:\/\//.test(spec) ? (requirementName(spec) ?? []) : [];
      }),
    );
    facts.packages.push({
      ecosystem: 'python',
      name: dir.split('/').pop() || source,
      file: list[0]!.path,
      private: true,
      scripts: [],
      dependencies: [...new Set(deps)],
    });
  }
}

export function readFacts(source: string, files: SourceFile[]): { facts: RepoFacts; warnings: BuildWarning[] } {
  const facts: RepoFacts = { packages: [], apis: [], services: [], workflows: [], flows: [], pipelines: [] };
  const warnings: BuildWarning[] = [];
  for (const file of files) {
    try {
      readerFor(file.path)?.(file, facts);
    } catch (e) {
      warnings.push({ source, file: file.path, message: `Could not read: ${e instanceof Error ? e.message : String(e)}` });
    }
  }
  readRequirements(source, files, facts);
  return { facts, warnings };
}
