'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import type {
  ActivityEvent,
  Priority,
  Project,
  SavedView,
  SearchHit,
  SortKey,
  Tag,
  Task,
} from '@/lib/db/tasks';
import {
  dateKey,
  formatDate,
  isOverdue,
  listTodayTasks,
  localTodayKey,
} from '@/lib/dates';
import {
  archiveTaskAction,
  createTaskAction,
  projectAction,
  savedViewAction,
  settingsAction,
  snoozeTaskAction,
  statusTaskAction,
  tagAction,
  updateTaskAction,
} from './actions';

type View = 'Today' | 'Tasks' | 'Archive' | 'Projects' | 'Activity' | 'Settings';
type Order = 'asc' | 'desc';
type Editor = Task | 'new' | null;

interface ViewConfiguration {
  view: View;
  sort: SortKey;
  order: Order;
  tagIds: number[];
  priority: Priority | '';
  effort: number | '';
  projectId: number | '';
}

interface WorkspaceProps {
  tasks: Task[];
  archived: Task[];
  tags: Tag[];
  projects: Project[];
  views: SavedView[];
  activity: ActivityEvent[];
  settings: { theme: string; density: string };
}

const statuses = ['Todo', 'In-Progress', 'Complete'] as const;
const priorities = ['P0', 'P1', 'P2', 'P3'] as const;

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement &&
    (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));
}

function MarkedText({ text }: { text: string }) {
  const pieces = text.split(/([⟦⟧])/);
  let marked = false;
  return <>{pieces.map((piece, index) => {
    if (piece === '⟦') { marked = true; return null; }
    if (piece === '⟧') { marked = false; return null; }
    return marked ? <mark key={index}>{piece}</mark> : <span key={index}>{piece}</span>;
  })}</>;
}

function TaskForm({
  task,
  projects,
  tags,
  today,
  onDone,
}: {
  task?: Task;
  projects: Project[];
  tags: Tag[];
  today: string;
  onDone: () => void;
}) {
  return (
    <form className="task-form" action={task ? updateTaskAction : createTaskAction} onSubmit={onDone}>
      <input type="hidden" name="id" value={task?.id ?? ''} />
      <label>
        Title
        <input autoFocus name="title" defaultValue={task?.title} required placeholder="What needs doing?" />
      </label>
      <label>
        Description
        <textarea name="description" defaultValue={task?.description} placeholder="Add useful context" />
      </label>
      <div className="form-grid">
        <label>
          Due date
          <input type="date" name="dueDate" defaultValue={task ? dateKey(task.dueDate) : today} required />
        </label>
        <label>
          Start date
          <input type="date" name="startDate" defaultValue={task?.startDate ? dateKey(task.startDate) : ''} />
        </label>
        <label>
          Topic
          <input name="topic" defaultValue={task?.topic} placeholder="e.g. Research" />
        </label>
        <label>
          Project
          <select name="projectId" defaultValue={task?.projectId ?? ''}>
            <option value="">No project</option>
            {projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
          </select>
        </label>
        <label>
          Priority
          <select name="priority" defaultValue={task?.priority ?? 'P2'}>
            {priorities.map((priority) => <option key={priority}>{priority}</option>)}
          </select>
        </label>
        <label>
          Effort estimate
          <select name="effort" defaultValue={task?.effort ?? 1}>
            {[1, 2, 3, 5, 8].map((effort) => <option key={effort} value={effort}>{effort} points</option>)}
          </select>
        </label>
      </div>
      <label>
        Status
        <select name="status" defaultValue={task?.status ?? 'Todo'}>
          {statuses.map((status) => <option key={status}>{status}</option>)}
        </select>
      </label>
      <fieldset>
        <legend>Tags</legend>
        <div className="tag-picker">
          {tags.length ? tags.map((tag) => (
            <label className="tag-check" key={tag.id}>
              <input
                type="checkbox"
                name="tagIds"
                value={tag.id}
                defaultChecked={task?.tags.some((assigned) => assigned.id === tag.id)}
              />
              <span style={{ '--tag': tag.color } as React.CSSProperties}>{tag.name}</span>
            </label>
          )) : <small>Create tags in Settings to assign them here.</small>}
        </div>
      </fieldset>
      <button className="primary" type="submit">{task ? 'Save changes' : 'Create task'}</button>
    </form>
  );
}

function TaskCard({
  task,
  today,
  archived,
  hit,
  onEdit,
  onHistory,
}: {
  task: Task;
  today: string;
  archived: boolean;
  hit?: SearchHit;
  onEdit: (task: Task) => void;
  onHistory: (task: Task) => void;
}) {
  const overdue = Boolean(today) && isOverdue(task, today);
  return (
    <article className={`task-card ${overdue ? 'overdue' : ''}`} id={`task-${task.id}`} tabIndex={-1}>
      <div className="task-main">
        <div className="task-top">
          <span className={`status status-${task.status.toLowerCase().replace('-', '')}`}>{task.status}</span>
          <span className={`priority p-${task.priority.toLowerCase()}`}>{task.priority}</span>
          <span className="effort">{task.effort}pt</span>
        </div>
        <h3>{hit ? <MarkedText text={hit.highlightedTitle} /> : task.title}</h3>
        <p>{hit ? <MarkedText text={hit.snippet} /> : task.description || 'No description'}</p>
        <div className="task-meta">
          <span>{task.topic || 'Uncategorised'}</span>
          <span className={overdue ? 'due-late' : ''}>
            {overdue ? '⚠ Overdue · ' : 'Due '}{formatDate(task.dueDate)}
          </span>
          {task.startDate && <span>Starts {formatDate(task.startDate)}</span>}
          {task.tags.map((tag) => (
            <span className="tag" style={{ '--tag': tag.color } as React.CSSProperties} key={tag.id}>
              {tag.name}
            </span>
          ))}
        </div>
      </div>
      <div className="task-actions">
        <button aria-label={`Edit ${task.title}`} onClick={() => onEdit(task)}>Edit</button>
        <button aria-label={`View history for ${task.title}`} onClick={() => onHistory(task)}>History</button>
        {!archived && <>
          <form action={statusTaskAction}>
            <input type="hidden" name="id" value={task.id} />
            <select
              name="status"
              defaultValue={task.status}
              aria-label={`Status for ${task.title}`}
              onChange={(event) => event.currentTarget.form?.requestSubmit()}
            >
              {statuses.map((status) => <option key={status}>{status}</option>)}
            </select>
          </form>
          <form action={snoozeTaskAction}>
            <input type="hidden" name="id" value={task.id} />
            <input type="hidden" name="days" value="1" />
            <input type="hidden" name="today" value={today} />
            <button aria-label={`Snooze ${task.title} for one day`} type="submit">Snooze 1d</button>
          </form>
          <form action={archiveTaskAction}>
            <input type="hidden" name="id" value={task.id} />
            <button aria-label={`Archive ${task.title}`} type="submit">Archive</button>
          </form>
        </>}
      </div>
    </article>
  );
}

const fieldNames: Record<string, string> = {
  title: 'Title', description: 'Description', dueDate: 'Due date', startDate: 'Start date',
  topic: 'Topic', status: 'Status', priority: 'Priority', effort: 'Effort',
  projectId: 'Project', tagIds: 'Tags', archived: 'Archived',
};

function readableValue(field: string, value: unknown, projects: Project[], tags: Tag[]): string {
  if (value === null || value === undefined || value === '') return 'None';
  if ((field === 'dueDate' || field === 'startDate') && typeof value === 'number') return formatDate(value);
  if (field === 'projectId') return projects.find((project) => project.id === value)?.name ?? 'No project';
  if (field === 'tagIds' && Array.isArray(value)) {
    return value.map((id) => tags.find((tag) => tag.id === id)?.name ?? `Tag #${id}`).join(', ') || 'None';
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

function ActivityList({ events, tasks, projects, tags }: {
  events: ActivityEvent[];
  tasks: Task[];
  projects: Project[];
  tags: Tag[];
}) {
  return <div className="activity-list">{events.length ? events.map((event) => {
    const task = tasks.find((candidate) => candidate.id === event.taskId);
    const fields = Object.keys(event.newValues);
    return (
      <article className="activity" key={event.id}>
        <div className="activity-head">
          <span className="event-kind">{event.kind}</span>
          <b>{task?.title ?? `Task #${event.taskId}`}</b>
          <time dateTime={new Date(event.createdAt).toISOString()}>
            {new Date(event.createdAt).toISOString().replace('T', ' ').slice(0, 16)} UTC
          </time>
        </div>
        <div className="changes">
          {fields.map((field) => (
            <div key={field}>
              <span>{fieldNames[field] ?? field}</span>
              <del>{readableValue(field, event.previousValues[field], projects, tags)}</del>
              <span aria-hidden="true">→</span>
              <ins>{readableValue(field, event.newValues[field], projects, tags)}</ins>
            </div>
          ))}
        </div>
      </article>
    );
  }) : <p className="muted">No activity yet. Task changes will appear here.</p>}</div>;
}

function SettingsPanel({ tags, theme, density, onTheme, onDensity }: {
  tags: Tag[];
  theme: string;
  density: string;
  onTheme: (value: string) => void;
  onDensity: (value: string) => void;
}) {
  return (
    <div className="settings-stack">
      <section className="panel settings">
        <h2>Appearance</h2>
        <label>Theme
          <select value={theme} onChange={(event) => onTheme(event.target.value)}>
            <option value="system">System default</option>
            <option value="light">Light</option>
            <option value="dark">Dark</option>
          </select>
        </label>
        <label>Density
          <select value={density} onChange={(event) => onDensity(event.target.value)}>
            <option value="comfortable">Comfortable</option>
            <option value="compact">Compact</option>
          </select>
        </label>
      </section>
      <section className="panel">
        <h2>Tags</h2>
        <form className="inline-form" action={tagAction}>
          <input type="hidden" name="op" value="create" />
          <label><span>Tag name</span><input name="name" required placeholder="e.g. deep work" /></label>
          <label><span>Colour</span><input name="color" type="color" defaultValue="#5967e8" /></label>
          <button className="primary">Create tag</button>
        </form>
        <div className="tag-manager">
          {tags.map((tag) => <div key={tag.id} className="tag-row">
            <form action={tagAction}>
              <input type="hidden" name="op" value="rename" />
              <input type="hidden" name="id" value={tag.id} />
              <label><span className="sr-only">Name for {tag.name}</span><input name="name" defaultValue={tag.name} required /></label>
              <label><span className="sr-only">Colour for {tag.name}</span><input name="color" type="color" defaultValue={tag.color} /></label>
              <button>Save</button>
            </form>
            <form action={tagAction}>
              <input type="hidden" name="op" value="delete" />
              <input type="hidden" name="id" value={tag.id} />
              <button className="danger" aria-label={`Delete tag ${tag.name}`}>Delete</button>
            </form>
          </div>)}
        </div>
      </section>
    </div>
  );
}

function fuzzyScore(candidate: string, query: string): number | null {
  const text = candidate.toLowerCase();
  const needle = query.toLowerCase().trim();
  if (!needle) return 0;
  let position = 0;
  let score = 0;
  for (const character of needle) {
    const found = text.indexOf(character, position);
    if (found < 0) return null;
    score += found - position;
    position = found + 1;
  }
  return score + text.length / 100;
}

function Palette({ tasks, onClose, onView, onTask, onCreate, onSearch }: {
  tasks: Task[];
  onClose: () => void;
  onView: (view: View) => void;
  onTask: (task: Task) => void;
  onCreate: () => void;
  onSearch: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selected, setSelected] = useState(0);
  const commands = [
    { label: 'Create task', action: onCreate },
    { label: 'Go to Tasks', action: () => onView('Tasks') },
    { label: 'Go to Today', action: () => onView('Today') },
    { label: 'Go to Archive', action: () => onView('Archive') },
    { label: 'Go to Projects', action: () => onView('Projects') },
    { label: 'Go to Activity', action: () => onView('Activity') },
    { label: 'Go to Settings', action: () => onView('Settings') },
    { label: 'Focus Search', action: onSearch },
  ];
  const results = [
    ...commands.map((command) => ({ ...command, kind: 'Command' })),
    ...tasks.map((task) => ({ label: task.title, action: () => onTask(task), kind: task.topic || 'Task' })),
  ].map((item) => ({ item, score: fuzzyScore(item.label, query) }))
    .filter((entry): entry is { item: typeof commands[number] & { kind: string }; score: number } => entry.score !== null)
    .sort((left, right) => left.score - right.score)
    .slice(0, 10);

  useEffect(() => setSelected(0), [query]);
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && onClose()}>
      <section className="palette" role="dialog" aria-modal="true" aria-label="Command palette">
        <input
          autoFocus
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') { event.preventDefault(); setSelected((value) => Math.min(value + 1, results.length - 1)); }
            if (event.key === 'ArrowUp') { event.preventDefault(); setSelected((value) => Math.max(value - 1, 0)); }
            if (event.key === 'Enter' && results[selected]) { event.preventDefault(); results[selected].item.action(); onClose(); }
          }}
          placeholder="Type a command or task…"
          aria-label="Find commands and tasks"
        />
        <div role="listbox">
          {results.map(({ item }, index) => (
            <button
              role="option"
              aria-selected={selected === index}
              className={selected === index ? 'selected' : ''}
              key={`${item.kind}-${item.label}`}
              onMouseEnter={() => setSelected(index)}
              onClick={() => { item.action(); onClose(); }}
            >
              <span>{item.kind === 'Command' ? '↗' : '▱'} {item.label}</span><small>{item.kind}</small>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function Workspace({ tasks, archived, tags, projects, views, activity, settings }: WorkspaceProps) {
  const [view, setView] = useState<View>('Tasks');
  const [editor, setEditor] = useState<Editor>(null);
  const [historyTask, setHistoryTask] = useState<Task | null>(null);
  const [query, setQuery] = useState('');
  const [searchHits, setSearchHits] = useState<SearchHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [sort, setSort] = useState<SortKey>('dueDate');
  const [order, setOrder] = useState<Order>('asc');
  const [tagFilter, setTagFilter] = useState<number[]>([]);
  const [priorityFilter, setPriorityFilter] = useState<Priority | ''>('');
  const [effortFilter, setEffortFilter] = useState<number | ''>('');
  const [projectFilter, setProjectFilter] = useState<number | ''>('');
  const [palette, setPalette] = useState(false);
  const [help, setHelp] = useState(false);
  const [theme, setTheme] = useState(settings.theme);
  const [density, setDensity] = useState(settings.density);
  const [today, setToday] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const allTasks = useMemo(() => [...tasks, ...archived], [tasks, archived]);

  useEffect(() => setToday(localTodayKey()), []);
  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    document.documentElement.dataset.density = density;
  }, [theme, density]);
  useEffect(() => {
    if (!query.trim()) { setSearchHits([]); setSearching(false); return; }
    setSearching(true);
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await fetch(`/api/search?q=${encodeURIComponent(query)}`, { signal: controller.signal });
        if (!response.ok) throw new Error('Search failed');
        setSearchHits(await response.json() as SearchHit[]);
      } catch (error) {
        if (!controller.signal.aborted) {
          console.error(error);
          setSearchHits([]);
        }
      } finally {
        if (!controller.signal.aborted) setSearching(false);
      }
    }, 160);
    return () => { window.clearTimeout(timer); controller.abort(); };
  }, [query]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault(); setPalette(true); return;
      }
      if (event.key === 'Escape') {
        setPalette(false); setHelp(false); setEditor(null); setHistoryTask(null); return;
      }
      if (!isTyping(event.target) && event.key === '?') { event.preventDefault(); setHelp(true); }
      if (!isTyping(event.target) && event.key.toLowerCase() === 'n') { event.preventDefault(); setEditor('new'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const configuration: ViewConfiguration = {
    view, sort, order, tagIds: tagFilter, priority: priorityFilter,
    effort: effortFilter, projectId: projectFilter,
  };
  const applySavedView = (saved: SavedView) => {
    const config = JSON.parse(saved.configuration) as Partial<ViewConfiguration>;
    if (config.view) setView(config.view);
    if (config.sort) setSort(config.sort);
    if (config.order) setOrder(config.order);
    setTagFilter(config.tagIds ?? []);
    setPriorityFilter(config.priority ?? '');
    setEffortFilter(config.effort ?? '');
    setProjectFilter(config.projectId ?? '');
  };

  const displayed = useMemo(() => {
    let result = view === 'Archive' ? [...archived] : view === 'Today' && today
      ? listTodayTasks(tasks, today)
      : [...tasks];
    if (projectFilter !== '') result = result.filter((task) => task.projectId === projectFilter);
    if (priorityFilter) result = result.filter((task) => task.priority === priorityFilter);
    if (effortFilter !== '') result = result.filter((task) => task.effort === effortFilter);
    if (tagFilter.length) result = result.filter((task) =>
      tagFilter.every((id) => task.tags.some((tag) => tag.id === id)),
    );
    if (query.trim()) {
      const ranks = new Map(searchHits.map((hit, index) => [hit.id, index]));
      result = result.filter((task) => ranks.has(task.id))
        .sort((left, right) => ranks.get(left.id)! - ranks.get(right.id)!);
      return result;
    }
    if (view === 'Today') return result;
    const direction = order === 'asc' ? 1 : -1;
    const value = (task: Task): number | string => {
      if (sort === 'priority') return priorities.indexOf(task.priority);
      if (sort === 'effort') return task.effort;
      if (sort === 'topic') return task.topic.toLowerCase();
      if (sort === 'status') return statuses.indexOf(task.status);
      return task.dueDate;
    };
    return result.sort((left, right) => {
      const a = value(left); const b = value(right);
      const primary = a < b ? -1 : a > b ? 1 : 0;
      return primary * direction || left.dueDate - right.dueDate || left.id - right.id;
    });
  }, [archived, effortFilter, order, priorityFilter, projectFilter, query, searchHits, sort, tagFilter, tasks, today, view]);

  const nav = (target: View, icon: string) => (
    <button className={view === target ? 'nav active' : 'nav'} onClick={() => setView(target)}>
      <span aria-hidden="true">{icon}</span><span>{target}</span>
    </button>
  );
  const setAppearance = (key: 'theme' | 'density', value: string) => {
    if (key === 'theme') setTheme(value); else setDensity(value);
    const form = new FormData(); form.set('key', key); form.set('value', value); void settingsAction(form);
  };
  const title = projectFilter !== ''
    ? projects.find((project) => project.id === projectFilter)?.name ?? 'Project tasks'
    : view === 'Tasks' ? 'All tasks' : view;

  return (
    <div className="app-shell">
      <aside>
        <div className="brand"><span className="brand-mark">✓</span><span>Focusboard<small>COMS3011A · LAB 2</small></span></div>
        <nav aria-label="Main navigation">
          {nav('Today', '◷')}{nav('Tasks', '▦')}{nav('Projects', '⌂')}
          {nav('Archive', '□')}{nav('Activity', '◌')}{nav('Settings', '⚙')}
        </nav>
        <div className="side-note"><b>{tasks.length}</b><span>active tasks</span></div>
        <button className="shortcut" onClick={() => setHelp(true)}>⌨ Shortcuts <kbd>?</kbd></button>
      </aside>
      <main>
        <header>
          <div><p className="eyebrow">WORKSPACE / {view.toUpperCase()}</p><h1>{title}</h1></div>
          <div className="header-actions">
            <button onClick={() => setPalette(true)}>⌘K <span>Command palette</span></button>
            <button className="primary" onClick={() => setEditor('new')}>＋ New task</button>
          </div>
        </header>

        {view === 'Projects' ? (
          <section className="panel">
            <h2>Projects</h2>
            <form className="inline-form" action={projectAction}>
              <label><span>Project name</span><input name="name" placeholder="e.g. Lab submission" required /></label>
              <label><span>Description</span><input name="description" placeholder="Project purpose" /></label>
              <button className="primary">Create project</button>
            </form>
            <div className="project-grid">{projects.length ? projects.map((project) => (
              <article className="project-card" key={project.id}>
                <h3>{project.name}</h3><p>{project.description || 'No description'}</p>
                <div className="progress" aria-label={`${project.completion}% complete`}><i style={{ width: `${project.completion}%` }} /></div>
                <small>{project.completion}% complete</small>
                <button onClick={() => { setProjectFilter(project.id); setView('Tasks'); }}>Open project tasks</button>
              </article>
            )) : <div className="empty compact"><h2>No projects yet</h2><p>Create one to group related tasks.</p></div>}</div>
          </section>
        ) : view === 'Settings' ? (
          <SettingsPanel
            tags={tags} theme={theme} density={density}
            onTheme={(value) => setAppearance('theme', value)}
            onDensity={(value) => setAppearance('density', value)}
          />
        ) : view === 'Activity' ? (
          <section className="panel"><h2>Activity</h2><p className="muted">Append-only task events, newest first.</p>
            <ActivityList events={activity} tasks={allTasks} projects={projects} tags={tags} />
          </section>
        ) : <>
          <section className="toolbar">
            <label className="search">⌕<span className="sr-only">Search tasks with FTS5</span>
              <input ref={searchRef} value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search title or description…" />
            </label>
            <label>Sort
              <select value={sort} onChange={(event) => setSort(event.target.value as SortKey)} disabled={view === 'Today' || Boolean(query)}>
                <option value="dueDate">Due date</option><option value="priority">Priority → due date</option>
                <option value="effort">Effort</option><option value="topic">Topic</option><option value="status">Status</option>
              </select>
            </label>
            <label>Order
              <select value={order} onChange={(event) => setOrder(event.target.value as Order)} disabled={view === 'Today' || Boolean(query)}>
                <option value="asc">Ascending</option><option value="desc">Descending</option>
              </select>
            </label>
            <label>Priority
              <select value={priorityFilter} onChange={(event) => setPriorityFilter(event.target.value as Priority | '')}>
                <option value="">All</option>{priorities.map((priority) => <option key={priority}>{priority}</option>)}
              </select>
            </label>
            <label>Effort
              <select value={effortFilter} onChange={(event) => setEffortFilter(event.target.value ? Number(event.target.value) : '')}>
                <option value="">All</option>{[1, 2, 3, 5, 8].map((effort) => <option key={effort} value={effort}>{effort}pt</option>)}
              </select>
            </label>
            <label>Project
              <select value={projectFilter} onChange={(event) => setProjectFilter(event.target.value ? Number(event.target.value) : '')}>
                <option value="">All</option>{projects.map((project) => <option key={project.id} value={project.id}>{project.name}</option>)}
              </select>
            </label>
            <div className="filter-tags" aria-label="Filter by tags">
              {tags.map((tag) => <button
                className={tagFilter.includes(tag.id) ? 'selected' : ''}
                aria-pressed={tagFilter.includes(tag.id)} key={tag.id}
                onClick={() => setTagFilter((current) => current.includes(tag.id)
                  ? current.filter((id) => id !== tag.id) : [...current, tag.id])}
              >{tag.name}</button>)}
            </div>
          </section>

          <section className="saved-views" aria-label="Saved views">
            <form action={savedViewAction}>
              <input type="hidden" name="op" value="save" />
              <input type="hidden" name="configuration" value={JSON.stringify(configuration)} />
              <label><span className="sr-only">Saved view name</span><input name="name" required placeholder="Name this view" /></label>
              <button>Save current view</button>
            </form>
            {views.map((saved) => <div className="saved-view" key={saved.id}>
              <button onClick={() => applySavedView(saved)}>{saved.name}</button>
              <form action={savedViewAction}>
                <input type="hidden" name="op" value="delete" /><input type="hidden" name="id" value={saved.id} />
                <button aria-label={`Delete saved view ${saved.name}`}>×</button>
              </form>
            </div>)}
          </section>

          <section className="list-heading">
            <span>{searching ? 'Searching…' : `${displayed.length} ${view === 'Archive' ? 'archived' : 'active'} tasks`}</span>
            {view === 'Today' && <small>Overdue first, then due today, then remaining In-Progress work. Future-start tasks wait.</small>}
            {query && <small>Ranked SQLite FTS5 results</small>}
          </section>
          <div className="task-list">
            {displayed.length ? displayed.map((task) => (
              <TaskCard
                task={task} today={today} archived={view === 'Archive'}
                hit={searchHits.find((hit) => hit.id === task.id)}
                onEdit={setEditor} onHistory={setHistoryTask} key={task.id}
              />
            )) : <div className="empty"><div>✓</div><h2>{view === 'Today' ? 'Nothing actionable today' : query ? 'No search matches' : 'No tasks here'}</h2>
              <p>{view === 'Today' ? 'Future-start tasks stay out of Today until their start date.' : 'Create a task or adjust your filters.'}</p>
            </div>}
          </div>
        </>}

        {editor && <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && setEditor(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="task-form-title">
            <button className="close" onClick={() => setEditor(null)} aria-label="Close task form">×</button>
            <h2 id="task-form-title">{editor === 'new' ? 'New task' : 'Edit task'}</h2>
            <TaskForm task={editor === 'new' ? undefined : editor} projects={projects} tags={tags} today={today || dateKey(Date.now())} onDone={() => setEditor(null)} />
          </section>
        </div>}
        {historyTask && <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && setHistoryTask(null)}>
          <section className="modal history" role="dialog" aria-modal="true" aria-labelledby="history-title">
            <button autoFocus className="close" onClick={() => setHistoryTask(null)} aria-label="Close task history">×</button>
            <h2 id="history-title">History · {historyTask.title}</h2>
            <ActivityList events={activity.filter((event) => event.taskId === historyTask.id)} tasks={allTasks} projects={projects} tags={tags} />
          </section>
        </div>}
        {palette && <Palette tasks={tasks} onClose={() => setPalette(false)} onView={setView}
          onTask={(task) => setEditor(task)} onCreate={() => setEditor('new')}
          onSearch={() => { setView('Tasks'); window.setTimeout(() => searchRef.current?.focus()); }} />}
        {help && <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && setHelp(false)}>
          <section className="modal help" role="dialog" aria-modal="true" aria-labelledby="shortcuts-title">
            <button autoFocus className="close" onClick={() => setHelp(false)} aria-label="Close shortcuts">×</button>
            <h2 id="shortcuts-title">Keyboard shortcuts</h2>
            <p><kbd>⌘/Ctrl K</kbd> Open command palette</p><p><kbd>N</kbd> Create a task</p>
            <p><kbd>?</kbd> Show this reference</p><p><kbd>Esc</kbd> Close dialogs</p>
            <p>Use <kbd>Tab</kbd>, arrow keys, and <kbd>Enter</kbd> for every workflow.</p>
          </section>
        </div>}
      </main>
    </div>
  );
}
