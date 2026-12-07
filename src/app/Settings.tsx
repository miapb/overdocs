import { type DragEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import type { LlmConfig, ProjectConfig, SourceConfig } from '../core/config.ts';
import { Toolbar } from './Toolbar.tsx';
import { REVIEW_ROUTE, initials, plural, repoColor, useSite, withBase } from './site.ts';

interface Settings {
  sources: SourceConfig[];
  projects: ProjectConfig[];
  llm: LlmConfig | null;
}

interface Loaded {
  settings: Settings;
  file: string;
  saved: boolean;
  configFile?: string;
}

const settingsUrl = () => withBase('/_hub/settings');

const toSlug = (name: string) =>
  name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'repo';

function uniqueSlug(name: string, taken: string[]): string {
  const base = toSlug(name);
  let slug = base;
  for (let i = 2; taken.includes(slug); i++) slug = `${base}-${i}`;
  return slug;
}

function move<T>(list: T[], from: number, to: number): T[] {
  if (from === to || to < 0 || to >= list.length) return list;
  const next = [...list];
  next.splice(to, 0, ...next.splice(from, 1));
  return next;
}

/** A list the user reorders by dragging a row or with its up and down buttons. */
function Reorderable<T>({
  items,
  label,
  onChange,
  children,
}: {
  items: T[];
  label: (item: T) => string;
  onChange: (items: T[]) => void;
  children: (item: T, index: number) => ReactNode;
}) {
  const [dragged, setDragged] = useState<number>();
  const [over, setOver] = useState<number>();
  const list = useRef<HTMLOListElement>(null);
  const refocus = useRef<{ index: number; up: boolean }>(undefined);
  // Rows are keyed by index, so focus would stay on the row that took the moved one's place.
  useEffect(() => {
    const f = refocus.current;
    if (!f) return;
    refocus.current = undefined;
    const [up, down] = list.current?.children[f.index]?.querySelectorAll<HTMLButtonElement>('.edit-order button') ?? [];
    (f.up ? (up?.disabled ? down : up) : down?.disabled ? up : down)?.focus();
  });
  const step = (i: number, by: number) => {
    refocus.current = { index: i + by, up: by < 0 };
    onChange(move(items, i, i + by));
  };
  const drop = (e: DragEvent, to: number) => {
    e.preventDefault();
    if (dragged !== undefined) onChange(move(items, dragged, to));
    setDragged(undefined);
    setOver(undefined);
  };
  return (
    <ol className="edit-list" ref={list}>
      {items.map((item, i) => (
        <li
          key={i}
          className={['edit-row', dragged === i && 'dragging', over === i && dragged !== i && 'drop-here'].filter(Boolean).join(' ')}
          onDragOver={(e) => {
            if (dragged === undefined) return;
            e.preventDefault();
            setOver(i);
          }}
          onDrop={(e) => drop(e, i)}
        >
          <span
            className="drag-handle"
            draggable
            title="Drag to reorder"
            aria-hidden="true"
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move';
              // Firefox only starts a drag that carries data.
              e.dataTransfer.setData('text/plain', label(item));
              setDragged(i);
            }}
            onDragEnd={() => {
              setDragged(undefined);
              setOver(undefined);
            }}
          >
            ⋮⋮
          </span>
          <div className="edit-body">{children(item, i)}</div>
          <span className="edit-order">
            <button type="button" className="icon-button" aria-label={`Move ${label(item)} up`} disabled={i === 0} onClick={() => step(i, -1)}>
              ↑
            </button>
            <button
              type="button"
              className="icon-button"
              aria-label={`Move ${label(item)} down`}
              disabled={i === items.length - 1}
              onClick={() => step(i, 1)}
            >
              ↓
            </button>
          </span>
        </li>
      ))}
    </ol>
  );
}

function Field({ label, value, onChange, placeholder, wide }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string; wide?: boolean }) {
  return (
    <label className={wide ? 'field wide' : 'field'}>
      <span>{label}</span>
      <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </label>
  );
}

const blank = (v: string) => (v.trim() === '' ? undefined : v);

function RepoEditor({ source, onChange, onRemove }: { source: SourceConfig; onChange: (s: SourceConfig) => void; onRemove: () => void }) {
  const { site } = useSite();
  const set = (patch: Partial<SourceConfig>) => onChange({ ...source, ...patch });
  return (
    <>
      <div className="edit-title">
        <span className="avatar" style={{ background: repoColor(site, source.slug) }} aria-hidden="true">
          {initials(source.label ?? source.slug)}
        </span>
        <strong>{source.label || source.slug}</strong>
        <button type="button" className="text-button danger" onClick={onRemove}>
          Remove
        </button>
      </div>
      <div className="fields">
        <Field label="Name" value={source.label ?? ''} onChange={(v) => set({ label: blank(v) })} placeholder={source.slug} />
        <label className="field">
          <span>URL name</span>
          {/* Applied on blur: typed letter by letter, a slug can pass through another repo's and take its group places. */}
          <input
            key={source.slug}
            defaultValue={source.slug}
            onBlur={(e) => e.target.value !== source.slug && set({ slug: e.target.value })}
            onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
          />
        </label>
        {source.github !== undefined ? (
          <Field label="GitHub repo" value={source.github} onChange={(v) => set({ github: v })} placeholder="owner/name" wide />
        ) : source.gitlab !== undefined ? (
          <Field label="GitLab project" value={source.gitlab} onChange={(v) => set({ gitlab: v })} placeholder="group/name" wide />
        ) : source.azure !== undefined ? (
          <Field label="Azure DevOps repo" value={source.azure} onChange={(v) => set({ azure: v })} placeholder="organization/project/repo" wide />
        ) : (
          <Field label="Folder" value={source.local ?? ''} onChange={(v) => set({ local: blank(v) })} wide />
        )}
        <Field label="Branch" value={source.branch ?? ''} onChange={(v) => set({ branch: blank(v) })} placeholder="main" />
      </div>
    </>
  );
}

function GroupEditor({
  project,
  sources,
  onChange,
  onRemove,
}: {
  project: ProjectConfig;
  sources: SourceConfig[];
  onChange: (p: ProjectConfig) => void;
  onRemove: () => void;
}) {
  const set = (patch: Partial<ProjectConfig>) => onChange({ ...project, ...patch });
  // Members keep the order of the repo list, so one list decides the order everywhere.
  const toggle = (slug: string, on: boolean) => {
    const members = new Set(project.sources);
    if (on) members.add(slug);
    else members.delete(slug);
    set({ sources: sources.map((s) => s.slug).filter((s) => members.has(s)) });
  };
  return (
    <>
      <div className="edit-title">
        <span className="avatar avatar-project" aria-hidden="true">
          {initials(project.label ?? project.slug)}
        </span>
        <strong>{project.label || project.slug}</strong>
        <button type="button" className="text-button danger" onClick={onRemove}>
          Remove
        </button>
      </div>
      <div className="fields">
        <Field label="Name" value={project.label ?? ''} onChange={(v) => set({ label: blank(v) })} placeholder={project.slug} />
        <Field label="URL name" value={project.slug} onChange={(v) => set({ slug: v })} />
        <Field label="Description" value={project.description ?? ''} onChange={(v) => set({ description: blank(v) })} wide />
      </div>
      <fieldset className="members">
        <legend>Repos in this group</legend>
        {sources.map((s) => (
          <label key={s.slug} className="check">
            <input type="checkbox" checked={project.sources.includes(s.slug)} onChange={(e) => toggle(s.slug, e.target.checked)} />
            {s.label || s.slug}
          </label>
        ))}
      </fieldset>
    </>
  );
}

const REPO_KINDS = {
  local: { label: 'Folder on this PC', field: 'Folder path', placeholder: '../my-repo or C:\\path\\to\\repo' },
  github: { label: 'GitHub repo', field: 'GitHub repo', placeholder: 'owner/name' },
  gitlab: { label: 'GitLab project', field: 'GitLab project', placeholder: 'group/name' },
  azure: { label: 'Azure DevOps repo', field: 'Azure DevOps repo', placeholder: 'organization/project/repo' },
};
type RepoKind = keyof typeof REPO_KINDS;

function AddRepo({ taken, onAdd }: { taken: string[]; onAdd: (s: SourceConfig) => void }) {
  const [kind, setKind] = useState<RepoKind>('local');
  const [value, setValue] = useState('');
  const add = () => {
    const v = value.trim().replace(/[\\/]+$/, '');
    if (!v) return;
    const name = v.split(/[\\/]/).pop()!;
    onAdd({ slug: uniqueSlug(name, taken), label: name, [kind]: v });
    setValue('');
  };
  return (
    <form
      className="add-row"
      onSubmit={(e) => {
        e.preventDefault();
        add();
      }}
    >
      <select aria-label="Where the repo is" value={kind} onChange={(e) => setKind(e.target.value as RepoKind)}>
        {Object.entries(REPO_KINDS).map(([k, { label }]) => (
          <option key={k} value={k}>
            {label}
          </option>
        ))}
      </select>
      <input
        aria-label={REPO_KINDS[kind].field}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder={REPO_KINDS[kind].placeholder}
      />
      <button type="submit" className="button">
        Add repo
      </button>
    </form>
  );
}

function ModelEditor({ llm, onChange }: { llm: LlmConfig | null; onChange: (l: LlmConfig | null) => void }) {
  const value = llm ?? { baseUrl: '', model: '' };
  const set = (patch: Partial<LlmConfig>) => {
    const next = { ...value, ...patch };
    onChange(next.baseUrl.trim() || next.model.trim() ? next : null);
  };
  return (
    <div className="fields">
      <Field label="API base URL" value={value.baseUrl} onChange={(v) => set({ baseUrl: v })} placeholder="http://localhost:11434/v1" wide />
      <Field label="Model" value={value.model} onChange={(v) => set({ model: v })} placeholder="qwen3.5:9b" />
      <Field label="Reasoning effort" value={value.reasoningEffort ?? ''} onChange={(v) => set({ reasoningEffort: blank(v) })} placeholder="none" />
      <Field label="API key variable" value={value.apiKeyEnv ?? ''} onChange={(v) => set({ apiKeyEnv: blank(v) })} placeholder="only for hosted APIs" />
    </div>
  );
}

export function Settings() {
  const { site } = useSite();
  const [loaded, setLoaded] = useState<Loaded>();
  const [draft, setDraft] = useState<Settings>();
  const [status, setStatus] = useState<{ kind: 'error' | 'saving' | 'saved'; text: string }>();

  useEffect(() => {
    document.title = 'Edit hub';
    fetch(settingsUrl())
      .then(async (res) => {
        const body = (await res.json()) as Loaded & { error?: string };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        setLoaded(body);
        setDraft(body.settings);
      })
      .catch((e: unknown) => setStatus({ kind: 'error', text: `Could not load the settings: ${e instanceof Error ? e.message : String(e)}` }));
  }, []);

  if (!draft || !loaded) {
    return (
      <>
        <Toolbar>
          <span aria-current="page">Edit hub</span>
        </Toolbar>
        <article className="content about">
          <h1>Edit hub</h1>
          <p className={status ? 'error' : 'muted'}>{status?.text ?? 'Loading…'}</p>
        </article>
      </>
    );
  }

  const changed = JSON.stringify(draft) !== JSON.stringify(loaded.settings);
  const update = (patch: Partial<Settings>) => {
    setDraft({ ...draft, ...patch });
    setStatus(undefined);
  };
  const renameSource = (i: number, next: SourceConfig) => {
    const old = draft.sources[i]!.slug;
    update({
      sources: draft.sources.map((s, j) => (j === i ? next : s)),
      projects: draft.projects.map((p) => ({ ...p, sources: p.sources.map((s) => (s === old ? next.slug : s)) })),
    });
  };
  const removeSource = (i: number) => {
    const slug = draft.sources[i]!.slug;
    update({
      sources: draft.sources.filter((_, j) => j !== i),
      projects: draft.projects.map((p) => ({ ...p, sources: p.sources.filter((s) => s !== slug) })),
    });
  };
  const reorderSources = (sources: SourceConfig[]) => {
    const rank = new Map(sources.map((s, i) => [s.slug, i]));
    update({ sources, projects: draft.projects.map((p) => ({ ...p, sources: [...p.sources].sort((a, b) => rank.get(a)! - rank.get(b)!) })) });
  };
  const save = async () => {
    setStatus({ kind: 'saving', text: 'Saving and reading the repos. A large repo can take a minute the first time.' });
    try {
      const res = await fetch(settingsUrl(), { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(draft) });
      const body = (await res.json()) as { error?: string; warning?: string };
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setLoaded({ ...loaded, settings: draft, saved: true });
      setStatus(
        body.warning
          ? { kind: 'error', text: `Saved, but the hub can't read the repos, so it keeps showing the old ones. ${body.warning}` }
          : { kind: 'saved', text: 'Saved. The hub reloads with the new repos in a moment.' },
      );
    } catch (e) {
      setStatus({ kind: 'error', text: e instanceof Error ? e.message : String(e) });
    }
  };

  return (
    <>
      <Toolbar>
        <span aria-current="page">Edit hub</span>
      </Toolbar>
      <article className="content about settings">
        <h1>Edit hub</h1>
        <p className="lead">Which repos the hub reads, how they are grouped, and in which order.</p>
        <p className="muted small">
          Saved to <code>{loaded.file}</code>
          {loaded.saved ? '. ' : ' (not created yet). '}
          {loaded.configFile && (
            <>
              Its repos, groups and model replace the ones in <code>{loaded.configFile}</code>; other options stay there.{' '}
            </>
          )}
          This page is only in <code>npm run dev</code>; a built site can't be edited.
        </p>
        {site.generated && (
          <p className="settings-note">
            {site.generated.toReview > 0
              ? `${plural(site.generated.toReview, 'text')} written by the model ${site.generated.toReview === 1 ? 'waits' : 'wait'} for a person to read them.`
              : 'Every text the model wrote has been read by a person.'}{' '}
            <Link to={REVIEW_ROUTE}>Check AI-written texts</Link>
          </p>
        )}

        <section>
          <h2>Repos</h2>
          <p className="muted">The order here is the order in the sidebar and in each group.</p>
          <Reorderable items={draft.sources} label={(s) => s.label || s.slug} onChange={reorderSources}>
            {(s, i) => <RepoEditor source={s} onChange={(next) => renameSource(i, next)} onRemove={() => removeSource(i)} />}
          </Reorderable>
          <AddRepo taken={draft.sources.map((s) => s.slug)} onAdd={(s) => update({ sources: [...draft.sources, s] })} />
        </section>

        <section>
          <h2>Groups</h2>
          <p className="muted">Each group is a project with its own overview page. Repos in no group are listed under Other repos.</p>
          {draft.projects.length > 0 && (
            <Reorderable items={draft.projects} label={(p) => p.label || p.slug} onChange={(projects) => update({ projects })}>
              {(p, i) => (
                <GroupEditor
                  project={p}
                  sources={draft.sources}
                  onChange={(next) => update({ projects: draft.projects.map((x, j) => (j === i ? next : x)) })}
                  onRemove={() => update({ projects: draft.projects.filter((_, j) => j !== i) })}
                />
              )}
            </Reorderable>
          )}
          <button
            type="button"
            className="button"
            onClick={() => {
              const slug = uniqueSlug('group', draft.projects.map((p) => p.slug));
              update({ projects: [...draft.projects, { slug, label: 'New group', sources: [] }] });
            }}
          >
            Add group
          </button>
        </section>

        <section>
          <h2>Model for summaries</h2>
          <p className="muted">
            Used by <code>npm run summarize</code>. Any OpenAI-compatible API; leave both empty for none.
          </p>
          <ModelEditor llm={draft.llm} onChange={(llm) => update({ llm })} />
        </section>

        <div className="save-bar">
          <button type="button" className="button primary" disabled={!changed || status?.kind === 'saving'} onClick={save}>
            Save
          </button>
          <button
            type="button"
            className="button"
            disabled={!changed}
            onClick={() => {
              setDraft(loaded.settings);
              setStatus(undefined);
            }}
          >
            Undo changes
          </button>
          <span role="status" className={status?.kind === 'error' ? 'error' : 'muted'}>
            {status?.text ?? (changed ? 'Unsaved changes.' : '')}
          </span>
        </div>
      </article>
    </>
  );
}
