import type { SourceFile } from './types.ts';

/** An Airflow DAG, read from its Python source without running it. */
export interface PipelineFact {
  name: string;
  file: string;
  description?: string;
  /** Cron or preset, "datasets" when it waits for data, absent when it only runs by hand. */
  schedule?: string;
  /** Dataset (Asset) URIs it waits for. */
  consumes: string[];
  /** Dataset (Asset) URIs its tasks update. */
  produces: string[];
}

// Index just past the string literal that starts at `i`.
function stringEnd(src: string, i: number): number {
  const q = src.startsWith(src[i]!.repeat(3), i) ? src[i]!.repeat(3) : src[i]!;
  for (let j = i + q.length; j < src.length; j++) {
    if (src[j] === '\\') j++;
    else if (src.startsWith(q, j)) return j + q.length;
  }
  return src.length;
}

function lineEnd(src: string, i: number): number {
  const eol = src.indexOf('\n', i);
  return eol === -1 ? src.length : eol;
}

// Index just past the bracket that closes the one at `open`, skipping strings and comments.
function closing(src: string, open: number): number {
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    const c = src[i]!;
    if (c === '#') i = lineEnd(src, i);
    else if (c === '"' || c === "'") i = stringEnd(src, i) - 1;
    else if ('([{'.includes(c)) depth++;
    else if (')]}'.includes(c) && --depth === 0) return i + 1;
  }
  return src.length;
}

// Looks up `name=` among a call's top-level arguments: strings and nested brackets are blanked out first.
function keywords(args: string): (name: string) => string | undefined {
  let top = '';
  for (let i = 0; i < args.length; ) {
    const c = args[i]!;
    const end = c === '#' ? lineEnd(args, i) : c === '"' || c === "'" ? stringEnd(args, i) : '([{'.includes(c) ? closing(args, i) : i + 1;
    top += end === i + 1 ? c : (c === '#' ? '#' : '_').repeat(end - i);
    i = end;
  }
  return (name) => {
    const m = new RegExp(`(?:^|[,\\s])${name}\\s*=`).exec(top);
    if (!m) return undefined;
    const start = m.index + m[0].length;
    const end = /[,#]/.exec(top.slice(start))?.index;
    return args.slice(start, end === undefined ? undefined : start + end).trim();
  };
}

function literal(expr: string | undefined): string | undefined {
  const at = expr ? /^[rbfu]{0,2}(?=['"])/i.exec(expr)?.[0].length : undefined;
  if (!expr || at === undefined) return undefined;
  const q = expr.startsWith(expr[at]!.repeat(3), at) ? 3 : 1;
  const text = expr.slice(at + q, stringEnd(expr, at) - q);
  return /r/i.test(expr.slice(0, at)) ? text : text.replace(/\\(['"\\])/g, '$1');
}

export function readAirflow(file: SourceFile): PipelineFact[] {
  const src = file.content;
  if (!/^\s*(?:from|import)\s+airflow\b/m.test(src)) return [];
  const commented = (i: number) => src.slice(src.lastIndexOf('\n', i) + 1, i).includes('#');
  const datasets = new Map<string, string>();
  for (const m of src.matchAll(/^\s*(\w+)\s*(?::[^=\n]+)?=\s*(?:Dataset|Asset)\(\s*(?:uri\s*=\s*)?[rbfu]?(['"])(.+?)\2/gm)) {
    datasets.set(m[1]!, m[3]!);
  }
  const uris = (expr: string | undefined) => {
    if (!expr) return [];
    const found = [...expr.matchAll(/(?:Dataset|Asset)\(\s*(?:uri\s*=\s*)?[rbfu]?(['"])(.+?)\1/g)].map((m) => m[2]!);
    for (const m of expr.matchAll(/\b\w+\b/g)) {
      const uri = datasets.get(m[0]);
      if (uri) found.push(uri);
    }
    return [...new Set(found)];
  };

  const dags: (PipelineFact & { at: number })[] = [];
  // A DAG( inside another DAG's arguments is not a DAG; skipping it also keeps unbalanced files linear.
  let argsEnd = 0;
  for (const m of src.matchAll(/\bDAG\(|@dag\(/g)) {
    if (m.index < argsEnd || commented(m.index)) continue;
    const open = m.index + m[0].length - 1;
    argsEnd = closing(src, open);
    const args = src.slice(open + 1, argsEnd - 1);
    const keyword = keywords(args);
    let name = literal(keyword('dag_id')) ?? (m[0] === 'DAG(' ? literal(args.trim()) : undefined);
    if (!name && m[0] === '@dag(') name = /def\s+(\w+)/.exec(src.slice(open))?.[1];
    if (!name) continue;
    const scheduleExpr = keyword('schedule') ?? keyword('schedule_interval');
    const consumes = uris(scheduleExpr);
    const schedule = consumes.length ? 'datasets' : scheduleExpr && scheduleExpr !== 'None' ? (literal(scheduleExpr) ?? scheduleExpr) : undefined;
    dags.push({ at: m.index, name, file: file.path, description: literal(keyword('description')), schedule, consumes, produces: [] });
  }
  if (dags.length === 0) return [];

  // Outlets belong to the DAG declared before them; task factories defined above every DAG go to the first.
  for (const m of src.matchAll(/\boutlets\s*=\s*/g)) {
    if (commented(m.index)) continue;
    const start = m.index + m[0].length;
    const expr = '([{'.includes(src[start] ?? '') ? src.slice(start, closing(src, start)) : (/^[^,)\n]+/.exec(src.slice(start))?.[0] ?? '');
    const owner = dags.filter((d) => d.at < m.index).at(-1) ?? dags[0]!;
    for (const uri of uris(expr)) if (!owner.produces.includes(uri)) owner.produces.push(uri);
  }
  return dags.map(({ at: _, ...dag }) => dag);
}
