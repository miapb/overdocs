import { type CSSProperties, type ReactNode, useEffect } from 'react';
import { Link, useParams } from 'react-router';
import type { RepoLink } from '../core/cross-repo.ts';
import type { ExportFact, ExportKind } from '../core/exports.ts';
import type { PackageFact, RepoFacts } from '../core/facts.ts';
import { encodePath, repoLink } from '../core/links.ts';
import type { SiteSource } from '../core/types.ts';
import { RepoAvatar } from './Avatar.tsx';
import { Toolbar } from './Toolbar.tsx';
import { aboutRoute, hasFacts, plural, repoColor, useFacts, useSite } from './site.ts';

export function FileLink({ source, file }: { source: SiteSource; file: string }) {
  if (!source.repoUrl) return <code>{file}</code>;
  return (
    <a href={repoLink(source, 'blob', encodePath(file))} target="_blank" rel="noreferrer">
      <code>{file}</code>
    </a>
  );
}

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <span className="muted">none</span>;
  return <>{items.join(', ')}</>;
}

function RepoLinks({ title, links, other }: { title: string; links: RepoLink[]; other: (l: RepoLink) => string }) {
  const { site } = useSite();
  if (links.length === 0) return null;
  return (
    <>
      <h3>{title}</h3>
      <ul className="repo-list">
        {links.map((l) => {
          const slug = other(l);
          const target = site.sources.find((s) => s.slug === slug);
          return (
            <li key={`${l.from}|${l.to}|${l.name}|${l.file}`}>
              <Link to={aboutRoute(slug)} className="repo-item">
                <RepoAvatar slug={slug} />
                <span className="repo-item-text">
                  <span className="repo-item-title">{target?.label ?? slug}</span>
                  <span className="muted">
                    via <code>{l.name}</code>
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </>
  );
}

const TYPE_KINDS = new Set<ExportKind>(['interface', 'type']);

function ExportName({ source, name }: { source: SiteSource; name: ExportFact }) {
  const code = <code>{name.name}</code>;
  if (!source.repoUrl || !name.file) return code;
  return (
    <a href={repoLink(source, 'blob', `${encodePath(name.file)}#L${name.line}`)} target="_blank" rel="noreferrer">
      {code}
    </a>
  );
}

function PackageExportList({ source, pkg }: { source: SiteSource; pkg: PackageFact }) {
  return (
    <>
      {pkg.exports!.map((entry) => {
        const values = entry.names.filter((n) => !TYPE_KINDS.has(n.kind));
        const types = entry.names.filter((n) => TYPE_KINDS.has(n.kind));
        return (
          <details key={entry.entry} className="exports">
            <summary>
              <code>{entry.entry === '.' ? pkg.name : `${pkg.name}/${entry.entry.replace(/^\.\//, '')}`}</code>{' '}
              <span className="muted small">{plural(entry.names.length, 'name')}</span>
            </summary>
            <p className="muted small">
              From <FileLink source={source} file={entry.file} />
            </p>
            {values.length > 0 && (
              <dl>
                {values.map((n) => (
                  <div key={n.name}>
                    <dt>
                      <ExportName source={source} name={n} /> {n.kind !== 'unknown' && <span className="muted small">{n.kind}</span>}
                    </dt>
                    {n.doc && <dd>{n.doc}</dd>}
                  </div>
                ))}
              </dl>
            )}
            {types.length > 0 && (
              <details>
                <summary>{plural(types.length, 'type')}</summary>
                <p>
                  {types.map((n, i) => (
                    <span key={n.name}>
                      {i > 0 && ', '}
                      <ExportName source={source} name={n} />
                    </span>
                  ))}
                </p>
              </details>
            )}
          </details>
        );
      })}
    </>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Facts({ source, facts, links }: { source: SiteSource; facts: RepoFacts; links: RepoLink[] }) {
  const uses = links.filter((l) => l.from === source.slug);
  const usedBy = links.filter((l) => l.to === source.slug);
  return (
    <>
      {(uses.length > 0 || usedBy.length > 0) && (
        <Section title="Other repos">
          <RepoLinks title="Uses" links={uses} other={(l) => l.to} />
          <RepoLinks title="Used by" links={usedBy} other={(l) => l.from} />
        </Section>
      )}
      {facts.packages.length > 0 && (
        <Section title="Packages">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Version</th>
                <th>Scripts</th>
                <th>Dependencies</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {facts.packages.map((p) => (
                <tr key={p.file}>
                  <td>
                    <code>{p.name}</code>
                    {p.private && <span className="muted"> · private</span>}
                    {p.description && <div className="muted">{p.description}</div>}
                  </td>
                  <td>{p.version ?? <span className="muted">none</span>}</td>
                  <td>
                    <List items={p.scripts} />
                  </td>
                  <td>
                    {p.dependencies.length > 0 ? (
                      <details>
                        <summary>{plural(p.dependencies.length, p.ecosystem === 'npm' ? 'npm package' : 'Python package')}</summary>
                        {p.dependencies.join(', ')}
                      </details>
                    ) : (
                      <span className="muted">none</span>
                    )}
                  </td>
                  <td>
                    <FileLink source={source} file={p.file} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {facts.packages.some((p) => p.exports) && (
        <Section title="What the packages export">
          <p className="muted">Read from the TypeScript sources, with the first sentence of each name's doc comment.</p>
          {facts.packages
            .filter((p) => p.exports)
            .map((p) => (
              <PackageExportList key={p.file} source={source} pkg={p} />
            ))}
        </Section>
      )}
      {facts.apis.length > 0 && (
        <Section title="APIs">
          {facts.apis.map((api) => (
            <div key={api.file}>
              <h3>
                {api.title}
                {api.version && <span className="muted"> {api.version}</span>}
              </h3>
              <p>
                <FileLink source={source} file={api.file} /> · {plural(api.endpoints.length, 'endpoint')}
              </p>
              {api.endpoints.length > 0 && (
                <table>
                  <thead>
                    <tr>
                      <th>Method</th>
                      <th>Path</th>
                      <th>Summary</th>
                    </tr>
                  </thead>
                  <tbody>
                    {api.endpoints.map((e) => (
                      <tr key={`${e.method} ${e.path}`}>
                        <td>
                          <span className="method">{e.method}</span>
                        </td>
                        <td>
                          <code>{e.path}</code>
                        </td>
                        <td>{e.summary ?? ''}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          ))}
        </Section>
      )}
      {facts.services.length > 0 && (
        <Section title="Services">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Image</th>
                <th>Ports</th>
                <th>Depends on</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {facts.services.map((s) => (
                <tr key={`${s.file}|${s.name}`}>
                  <td>
                    <code>{s.name}</code>
                  </td>
                  <td>{s.image ? <code>{s.image}</code> : <span className="muted">built here</span>}</td>
                  <td>
                    <List items={s.ports} />
                  </td>
                  <td>
                    <List items={s.dependsOn} />
                  </td>
                  <td>
                    <FileLink source={source} file={s.file} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {facts.pipelines.length > 0 && (
        <Section title="Pipelines">
          <table>
            <thead>
              <tr>
                <th>DAG</th>
                <th>Runs</th>
                <th>Waits for</th>
                <th>Updates</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {facts.pipelines.map((p) => (
                <tr key={`${p.file}|${p.name}`}>
                  <td>
                    <code>{p.name}</code>
                    {p.description && <div className="muted">{p.description}</div>}
                  </td>
                  <td>{p.schedule === 'datasets' ? 'when its data updates' : (p.schedule ?? 'by hand')}</td>
                  <td>
                    <List items={p.consumes} />
                  </td>
                  <td>
                    <List items={p.produces} />
                  </td>
                  <td>
                    <FileLink source={source} file={p.file} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
      {facts.workflows.length > 0 && (
        <Section title="Workflows">
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Runs on</th>
                <th>Jobs</th>
                <th>File</th>
              </tr>
            </thead>
            <tbody>
              {facts.workflows.map((w) => (
                <tr key={w.file}>
                  <td>{w.name}</td>
                  <td>
                    <List items={w.triggers} />
                  </td>
                  <td>
                    <List items={w.jobs} />
                  </td>
                  <td>
                    <FileLink source={source} file={w.file} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>
      )}
    </>
  );
}

export function About() {
  const { site } = useSite();
  const { slug } = useParams();
  const { facts, failed } = useFacts();
  const source = site.sources.find((s) => s.slug === slug);
  const repo = source && facts?.repos[source.slug];

  useEffect(() => {
    if (source) document.title = `About ${source.label} · ${site.title}`;
  }, [source, site.title]);

  if (!source) {
    return (
      <>
        <Toolbar />
        <article className="content">
          <h1>Page not found</h1>
          <p>
            There is no repo called <code>{slug}</code> in the hub. <Link to="/">Back to the start page</Link>.
          </p>
        </article>
      </>
    );
  }

  const counts = repo
    ? [
        repo.packages.length > 0 && plural(repo.packages.length, 'package'),
        repo.apis.length > 0 && plural(repo.apis.length, 'API'),
        repo.services.length > 0 && plural(repo.services.length, 'service'),
        repo.pipelines.length > 0 && plural(repo.pipelines.length, 'pipeline'),
        repo.workflows.length > 0 && plural(repo.workflows.length, 'workflow'),
      ].filter(Boolean)
    : [];

  return (
    <>
      <Toolbar>
        {source.home ? <Link to={source.home}>{source.label}</Link> : <span>{source.label}</span>}
        <span aria-current="page">About</span>
      </Toolbar>
      <article className="content about">
        <div className="chips">
          <span className="chip chip-repo" style={{ '--repo': repoColor(site, source.slug) } as CSSProperties}>
            <span className="dot" aria-hidden="true" />
            {source.label}
          </span>
        </div>
        <h1>About {source.label}</h1>
        {failed && <p className="error">Could not load the code facts.</p>}
        {!facts && !failed && <p className="muted">Loading…</p>}
        {facts && !hasFacts(repo) && <p className="lead">No package, API, service, Airflow or workflow files were found in this repo.</p>}
        {facts && repo && hasFacts(repo) && (
          <>
            <p className="lead">Read from the repo's own files: {counts.join(', ')}.</p>
            <Facts source={source} facts={repo} links={facts.links} />
          </>
        )}
      </article>
    </>
  );
}
