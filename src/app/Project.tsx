import { useEffect } from 'react';
import { Link, useParams } from 'react-router';
import type { RepoFacts } from '../core/facts.ts';
import type { Flow } from '../core/flows.ts';
import { projectDiagrams } from '../core/project-diagrams.ts';
import type { DiagramNote, SiteProject, SiteSource } from '../core/types.ts';
import { FileLink } from './About.tsx';
import { RepoAvatar } from './Avatar.tsx';
import { withCode } from './inline.tsx';
import { Mermaid } from './Mermaid.tsx';
import { Toolbar } from './Toolbar.tsx';
import { type FactsData, aboutRoute, countPages, hasFacts, plural, useFacts, useSite } from './site.ts';

function totals(repos: (RepoFacts | undefined)[]): string[] {
  const sum = (pick: (f: RepoFacts) => number) => repos.reduce((n, f) => n + (f ? pick(f) : 0), 0);
  const endpoints = sum((f) => f.apis.reduce((n, a) => n + a.endpoints.length, 0));
  const items: [number, string][] = [
    [sum((f) => f.packages.length), 'package'],
    [sum((f) => f.apis.length), 'API'],
    [endpoints, 'endpoint'],
    [sum((f) => f.services.length), 'service'],
    [sum((f) => f.pipelines.length), 'pipeline'],
    [sum((f) => f.workflows.length), 'workflow'],
  ];
  return items.flatMap(([n, word]) => (n ? [plural(n, word)] : []));
}

function RepoRow({ source, facts }: { source: SiteSource; facts?: RepoFacts }) {
  const { site } = useSite();
  const to = source.home ?? source.nav[0]?.route ?? (hasFacts(facts) ? aboutRoute(source.slug) : undefined);
  const text = source.intro ?? facts?.packages.find((p) => p.description)?.description;
  const pages = countPages(site, source.slug);
  const extra = facts ? totals([facts]).slice(0, 2) : [];
  const body = (
    <>
      <RepoAvatar slug={source.slug} />
      <span className="repo-item-text">
        <span className="repo-item-title">{source.label}</span>
        {text && <span className="muted">{text}</span>}
      </span>
      <span className="repo-item-meta">
        {plural(pages, 'page')}
        {extra.length > 0 && ` · ${extra.join(', ')}`}
      </span>
    </>
  );
  return (
    <li>
      {to ? (
        <Link to={to} className="repo-item">
          {body}
        </Link>
      ) : (
        <span className="repo-item">{body}</span>
      )}
    </li>
  );
}

function Connections({ project, facts }: { project: SiteProject; facts: FactsData }) {
  const { site } = useSite();
  const inProject = new Set(project.sources);
  const label = (slug: string) => site.sources.find((s) => s.slug === slug)?.label ?? slug;
  const links = facts.links.filter((l) => inProject.has(l.from) && inProject.has(l.to));
  if (links.length === 0) return null;
  return (
    <section>
      <h2>How the repos connect</h2>
      <ul>
        {links.map((l) => (
          <li key={`${l.from}|${l.to}|${l.name}|${l.file}`}>
            <Link to={aboutRoute(l.from)}>{label(l.from)}</Link> uses <Link to={aboutRoute(l.to)}>{label(l.to)}</Link> through{' '}
            <code>{l.name}</code>
          </li>
        ))}
      </ul>
    </section>
  );
}

function DiagramNoteBox({ note }: { note?: DiagramNote }) {
  if (!note) return null;
  return (
    <section className="summary" aria-label="How to read it">
      <p className="summary-label">How to read it</p>
      <p>{withCode(note.text)}</p>
      <p className="summary-note">
        Written by {note.model} from the diagram{note.reviewed ? ' and checked by a person.' : ' and can be wrong.'}
        {note.stale && ' The diagram has changed since; run npm run summarize -- --diagrams to update it.'}
      </p>
    </section>
  );
}

function DataFlow({ flows, chart, note }: { flows: Flow[]; chart: string; note?: DiagramNote }) {
  const { site } = useSite();
  const source = (slug: string) => site.sources.find((s) => s.slug === slug);
  const name = (end: string) => {
    const s = source(end);
    return s ? <Link to={aboutRoute(s.slug)}>{s.label}</Link> : end;
  };
  return (
    <section>
      <h2>Data flow</h2>
      <p className="muted">
        From each repo's <code>overdocs.yml</code> and the datasets its Airflow DAGs update and wait for. Dashed arrows are guessed from the code and may be wrong.
      </p>
      <Mermaid code={chart} />
      <DiagramNoteBox note={note} />
      <table>
        <thead>
          <tr>
            <th>From</th>
            <th>To</th>
            <th>Data</th>
            <th>How</th>
            <th>Source</th>
          </tr>
        </thead>
        <tbody>
          {flows.map((f) => {
            const repo = source(f.repo);
            return (
              <tr key={`${f.from}|${f.to}|${f.data ?? ''}`}>
                <td>{name(f.from)}</td>
                <td>{name(f.to)}</td>
                <td>{f.data ?? ''}</td>
                <td>{f.how ?? ''}</td>
                <td>
                  {repo && <FileLink source={repo} file={f.file} />}
                  {f.inferred && <span className="muted"> · inferred</span>}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </section>
  );
}

export function Project() {
  const { site, lang } = useSite();
  const { slug } = useParams();
  const { facts } = useFacts();
  const project = site.projects.find((p) => p.slug === slug);

  useEffect(() => {
    if (project) document.title = `${project.label} · ${site.title}`;
  }, [project, site.title]);

  if (!project) {
    return (
      <>
        <Toolbar />
        <article className="content">
          <h1>Page not found</h1>
          <p>
            There is no project called <code>{slug}</code> in the hub. <Link to="/">Back to the start page</Link>.
          </p>
        </article>
      </>
    );
  }

  const sources = project.sources.flatMap((s) => site.sources.find((x) => x.slug === s) ?? []);
  const diagrams = facts && projectDiagrams(project, site.sources, facts);
  const counts = facts ? totals(sources.map((s) => facts.repos[s.slug])) : [];

  return (
    <>
      <Toolbar>
        <span aria-current="page">{project.label}</span>
      </Toolbar>
      <article className="content about">
        <h1>{project.label}</h1>
        {project.description && <p className="lead">{project.description}</p>}
        <p className="muted">
          {plural(sources.length, 'repo')}
          {counts.length > 0 && `, ${counts.join(', ')}`}.
        </p>
        {project.summary && (
          <section>
            <h2>Summary</h2>
            {project.summary.text.split(/\n\s*\n/).map((p, i) => (
              <p key={i}>{withCode(p)}</p>
            ))}
            <p className="muted">
              Written by {project.summary.model} on {new Date(project.summary.generatedAt).toLocaleDateString(lang)} from the
              READMEs and code facts{project.summary.reviewed ? ', and checked by a person.' : '. It can be wrong.'}
              {project.summary.stale && ' The repos have changed since; run npm run summarize to update it.'}
            </p>
          </section>
        )}
        <section>
          <h2>Repos</h2>
          <ul className="repo-list">
            {sources.map((s) => (
              <RepoRow key={s.slug} source={s} facts={facts?.repos[s.slug]} />
            ))}
          </ul>
        </section>
        {diagrams && (
          <section>
            <h2>Architecture</h2>
            <p className="muted">Drawn from the repos' package, OpenAPI, compose and Airflow files. Solid arrows point from a repo to what it uses; dashed ones from a DAG to the DAGs its data triggers.</p>
            <Mermaid code={diagrams.architecture} />
            <DiagramNoteBox note={project.diagramNotes?.architecture} />
          </section>
        )}
        {diagrams?.flowChart && <DataFlow flows={diagrams.flows} chart={diagrams.flowChart} note={project.diagramNotes?.flows} />}
        {facts && <Connections project={project} facts={facts} />}
      </article>
    </>
  );
}
