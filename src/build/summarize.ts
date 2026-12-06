import { createHash } from 'node:crypto';
import type { LlmConfig, ResolvedProject } from '../core/config.ts';
import type { Flow } from '../core/flows.ts';
import type { RepoFacts } from '../core/facts.ts';
import { readableDiagram } from '../core/project-diagrams.ts';
import type { DiagramKind } from '../core/types.ts';

export interface Summary {
  /** Hash of the prompt, so an unchanged project is not sent again. */
  hash: string;
  model: string;
  text: string;
  generatedAt: string;
  /** Approved, and maybe corrected, by a person on the Review page; a new run drops it. */
  reviewed?: true;
}

/** A model's explanation of a glossary term, with the repos whose pages it was given. */
export interface TermSummary extends Summary {
  repos?: string[];
}

export interface ProjectInput {
  project: ResolvedProject;
  repos: { slug: string; label: string; readme?: string; facts?: RepoFacts }[];
  flows: Flow[];
}

const README_CHARS = 6000;

const SYSTEM = [
  'You write the summary at the top of a project page in an internal documentation hub.',
  'You get the README of each repository in the project and facts read from its code files.',
  'Write two or three short paragraphs of plain prose for a new team member: what the project is for,',
  'what each repository does in it, and how data moves between them. Use only the given material;',
  'if something is unclear, leave it out rather than guess. No headings, lists, Markdown or preamble.',
].join(' ');

function factLines(facts: RepoFacts | undefined): string[] {
  if (!facts) return [];
  return [
    ...facts.packages.map((p) => `package ${p.name}${p.description ? `: ${p.description}` : ''}`),
    ...facts.apis.map((a) => `API ${a.title} with ${a.endpoints.length} endpoints`),
    ...facts.services.map((s) => `service ${s.name}${s.image ? ` (${s.image})` : ''}`),
    ...facts.pipelines.map((p) => `Airflow DAG ${p.name}${p.description ? `: ${p.description}` : ''}`),
  ];
}

/** The text sent to the model: READMEs and code facts only, never source code. */
export function summaryPrompt(input: ProjectInput): string {
  const { project, repos, flows } = input;
  const parts = [`Project: ${project.label}`];
  if (project.description) parts.push(`Description: ${project.description}`);
  for (const r of repos) {
    const readme = r.readme && r.readme.length > README_CHARS ? `${r.readme.slice(0, README_CHARS)}\n[README cut]` : r.readme;
    const facts = factLines(r.facts).map((l) => `- ${l}`);
    parts.push(`## Repository ${r.label} (${r.slug})`, readme ?? '(no README)', ...(facts.length ? [facts.join('\n')] : []));
  }
  if (flows.length) {
    const lines = flows.map((f) => `- ${f.from} -> ${f.to}${f.data ? `: ${f.data}` : ''}${f.inferred ? ' (guessed)' : ''}`);
    parts.push('## Data flows', lines.join('\n'));
  }
  return parts.join('\n\n');
}

const PAGE_CHARS = 8000;

export const PAGE_SYSTEM = [
  'You write the "In short" box at the top of a page in an internal documentation hub.',
  'Readers include project managers who do not read code. In two or three plain sentences, say what the page',
  'is about and what a reader can do with it. Use only the page; if it is unclear, say less rather than guess.',
  'Write in the language the page is written in. No headings, lists, Markdown, code or preamble.',
].join(' ');

/** The text sent to the model for one page: its Markdown, cut when long. */
export function pagePrompt(page: { repo: string; title: string; markdown: string }): string {
  const body = page.markdown.length > PAGE_CHARS ? `${page.markdown.slice(0, PAGE_CHARS)}\n[page cut]` : page.markdown;
  return `Repository: ${page.repo}\nPage: ${page.title}\n\n${body}`;
}

export const PLAIN_SYSTEM = [
  'You rewrite a page of an internal documentation hub for readers who do not read code, such as project managers.',
  'Say what the page is about, why it matters and what a reader needs to know or do, in short paragraphs and, where',
  'it helps, a short list. Keep the names of systems, teams and data the page uses, and explain any term a newcomer',
  'would not know. Do not mention code, file names, folders, commands, scripts, environment variables or settings:',
  'say what they do instead. Use only the page; if it is unclear, say less rather than guess. At most 300 words, in',
  'the language the page is written in. Plain Markdown paragraphs and lists only: no headings, tables, code or preamble.',
].join(' ');

/** Pages shorter than this have little to rewrite. */
export const PLAIN_MIN_CHARS = 400;

export const TERM_SYSTEM = [
  'You explain a term for the glossary of an internal documentation hub. You get the term and passages from pages that use it.',
  'In one plain sentence, say what the term means here, for a reader new to the field, and spell out an abbreviation when the',
  'passages show what it stands for. Explain the term itself, not the tool or page that mentions it. Use only the passages. If they do not show what the term means, answer only UNKNOWN.',
  'Write in the language of the passages. No Markdown, quotes or preamble.',
].join(' ');

/** Answer that means the passages did not say enough; such terms are left out. */
export const UNKNOWN = 'UNKNOWN';

export function termPrompt(candidate: { term: string; snippets: string[] }): string {
  return `Term: ${candidate.term}\n\nPassages:\n${candidate.snippets.map((s) => `- …${s}…`).join('\n')}`;
}

export const DIAGRAM_SYSTEM = [
  'You write the short walkthrough under a diagram in an internal documentation hub, for readers who do not read code.',
  'You get its parts, every arrow in it and what the arrows mean. In three to five plain sentences, say what the diagram',
  'shows: the main parts and how they connect, starting where the work or the data starts. Name a connection only when',
  'it is in the list of arrows; parts not connected to anything stand alone. Use only the given lists. No headings,',
  'lists, Markdown or preamble.',
].join(' ');

const LEGEND: Record<DiagramKind, string> = {
  architecture:
    'Solid arrows point from a repository part to a package or service it uses. Dashed arrows go from an Airflow DAG to ' +
    'a DAG that waits for the data it updates.',
  flows: 'Arrows show data moving from one part to the other, with the data and how it moves. Dashed arrows are guessed from the code.',
};

export function diagramPrompt(input: { project: string; kind: DiagramKind; mermaid: string }): string {
  const name = input.kind === 'architecture' ? 'Architecture' : 'Data flow';
  return `Project: ${input.project}\nDiagram: ${name}\nArrows: ${LEGEND[input.kind]}\n\n${readableDiagram(input.mermaid)}`;
}

/** A person's verdict from the Review page: approve the text, as they may have corrected it, or take the approval back. */
export function reviewEntry(saved: Record<string, Summary>, key: string, verdict: { reviewed: boolean; text?: string }): Record<string, Summary> {
  const entry = Object.hasOwn(saved, key) ? saved[key] : undefined;
  if (!entry) throw new Error('Unknown text.');
  if (!verdict.reviewed) {
    const { reviewed: _, ...rest } = entry;
    return { ...saved, [key]: rest };
  }
  const text = verdict.text?.trim();
  if (!text) throw new Error('The text is empty.');
  return { ...saved, [key]: { ...entry, text, reviewed: true } };
}

export const promptHash = (model: string, prompt: string, system = SYSTEM) =>
  createHash('sha256').update(`${system}\n${model}\n${prompt}`).digest('hex').slice(0, 16);

export async function summarize(llm: LlmConfig, prompt: string, fetchImpl: typeof fetch = fetch, system = SYSTEM): Promise<string> {
  const key = llm.apiKeyEnv ? process.env[llm.apiKeyEnv] : undefined;
  if (llm.apiKeyEnv && !key) throw new Error(`Set ${llm.apiKeyEnv} to the API key for ${llm.baseUrl}.`);
  const res = await fetchImpl(`${llm.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(key && { Authorization: `Bearer ${key}` }) },
    body: JSON.stringify({
      model: llm.model,
      temperature: 0.2,
      // Streamed, so a slow local model can't run into the client's wait for the first byte.
      stream: true,
      ...(llm.reasoningEffort && { reasoning_effort: llm.reasoningEffort }),
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: prompt },
      ],
    }),
  });
  if (!res.ok || !res.body) throw new Error(`${llm.baseUrl} answered ${res.status}: ${(await res.text()).slice(0, 200)}`);
  let answer = '';
  const read = (line: string) => {
    const data = line.startsWith('data:') ? line.slice(5).trim() : '';
    if (!data || data === '[DONE]') return;
    const event = JSON.parse(data) as { choices?: { delta?: { content?: string } }[]; error?: { message?: string } };
    if (event.error) throw new Error(`${llm.baseUrl}: ${event.error.message ?? 'error'}`);
    answer += event.choices?.[0]?.delta?.content ?? '';
  };
  let buffer = '';
  for await (const chunk of res.body.pipeThrough(new TextDecoderStream())) {
    const lines = (buffer + chunk).split('\n');
    buffer = lines.pop()!;
    lines.forEach(read);
  }
  read(buffer);
  // Some local reasoning models put their thinking in the answer, at times without the opening tag.
  const text = answer
    .replace(/<think>[\s\S]*?<\/think>/g, '')
    .replace(/^[\s\S]*<\/think>/, '')
    .trim();
  if (!text) throw new Error(`${llm.baseUrl} returned no text.`);
  return text;
}
