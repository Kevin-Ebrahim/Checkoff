'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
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
import type { Statistics } from '@/lib/db/advanced';
import {
  dateKey,
  formatDate,
  isOverdue,
  listTodayTasks,
  localTodayKey,
} from '@/lib/dates';
import { parseFilterQuery } from '@/lib/filter-query';
import { CalendarView, QuickAdd, StatisticsView, TimelineView } from './advanced-views';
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
  undoAction,
  redoAction,
  endSeriesAction,
} from './actions';

type View = 'Today' | 'Tasks' | 'Board' | 'Calendar' | 'Timeline' | 'Archive' | 'Projects' | 'Activity' | 'Statistics' | 'Settings';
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
  statistics: Statistics;
  totalTasks: number;
  page: number;
  pageSize: number;
  settings: { theme: string; density: string };
}

const statuses = ['Todo', 'In-Progress', 'Complete'] as const;
const priorities = ['P0', 'P1', 'P2', 'P3'] as const;

type IconName = 'check' | 'clock' | 'tasks' | 'folder' | 'archive' | 'activity' |
  'settings' | 'keyboard' | 'plus' | 'search' | 'command' | 'task' | 'board' | 'calendar' | 'timeline' | 'statistics';

function Icon({ name }: { name: IconName }) {
  const content: Record<IconName, React.ReactNode> = {
    check: <path d="m5 12 4 4L19 6" />,
    clock: <><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>,
    tasks: <><path d="M9 6h11M9 12h11M9 18h11" /><path d="m3 6 1 1 2-2m-3 7 1 1 2-2m-3 7 1 1 2-2" /></>,
    folder: <path d="M3 7h7l2 2h9v9H3z" />,
    archive: <><path d="M4 8h16v11H4zM3 4h18v4H3z" /><path d="M10 12h4" /></>,
    activity: <><path d="M3 12a9 9 0 1 0 3-6.7" /><path d="M3 4v5h5M12 7v5l4 2" /></>,
    settings: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3m0 14v3M2 12h3m14 0h3M5 5l2 2m10 10 2 2M19 5l-2 2M7 17l-2 2" /></>,
    keyboard: <><rect x="2" y="5" width="20" height="14" rx="2" /><path d="M6 9h1m3 0h1m3 0h1m3 0h1M6 13h1m3 0h1m3 0h1m3 0h1M7 16h10" /></>,
    plus: <path d="M12 5v14M5 12h14" />,
    search: <><circle cx="10" cy="10" r="6" /><path d="m15 15 5 5" /></>,
    command: <><path d="M8 7h8M8 12h8M8 17h5" /><path d="m16 15 3 2-3 2" /></>,
    task: <><rect x="4" y="3" width="16" height="18" rx="2" /><path d="M8 8h8M8 12h8M8 16h5" /></>,
    board: <><rect x="3" y="4" width="5" height="16" rx="1" /><rect x="10" y="4" width="5" height="11" rx="1" /><rect x="17" y="4" width="4" height="14" rx="1" /></>,
    calendar: <><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M7 3v4m10-4v4M3 10h18M7 14h2m3 0h2m3 0h1M7 18h2m3 0h2" /></>,
    timeline: <><path d="M3 6h18M3 12h18M3 18h18" /><rect x="6" y="4" width="7" height="4" rx="1" /><rect x="11" y="10" width="8" height="4" rx="1" /><rect x="4" y="16" width="9" height="4" rx="1" /></>,
    statistics: <><path d="M4 20V10m6 10V4m6 16v-7m5 7H2" /></>,
  };
  return <svg className="icon" viewBox="0 0 24 24" aria-hidden="true" suppressHydrationWarning>{content[name]}</svg>;
}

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
  tasks,
  today,
  onDone,
}: {
  task?: Task;
  projects: Project[];
  tags: Tag[];
  tasks: Task[];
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
          Parent task
          <select name="parentId" defaultValue={task?.parentId ?? ''}>
            <option value="">No parent</option>
            {tasks.filter((candidate) => candidate.id !== task?.id).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.title}</option>)}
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
      <div className="form-grid">
        <label>
          Recurrence
          <select name="recurrenceRule" defaultValue={task?.recurrenceActive ? task.recurrenceRule ?? '' : ''}>
            <option value="">Does not repeat</option><option value="daily">Daily</option>
            <option value="weekly">Weekly</option><option value="monthly">Monthly</option><option value="custom">Custom days</option>
          </select>
        </label>
        <label>
          Repeat interval
          <input type="number" name="recurrenceInterval" min="1" defaultValue={task?.recurrenceInterval ?? 1} />
        </label>
      </div>
      <label>
        Blocked by
        <select name="blockerIds" multiple size={Math.min(Math.max(tasks.length, 2), 5)} defaultValue={task?.blockedBy.map(String) ?? []}>
          {tasks.filter((candidate) => candidate.id !== task?.id).map((candidate) => <option key={candidate.id} value={candidate.id}>{candidate.title} ({candidate.status})</option>)}
        </select>
        <small>Hold Ctrl/Cmd to select several blockers. Cycles are rejected.</small>
      </label>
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
  allTasks,
  onEdit,
  onHistory,
  onStatus,
}: {
  task: Task;
  today: string;
  archived: boolean;
  hit?: SearchHit;
  allTasks: Task[];
  onEdit: (task: Task) => void;
  onHistory: (task: Task) => void;
  onStatus: (task: Task, status: Task['status']) => void;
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
          {task.childProgress !== null && <span className="progress-label">Subtasks {task.childProgress}% complete</span>}
          {task.parentId && <span>Subtask of {allTasks.find((candidate) => candidate.id === task.parentId)?.title ?? `#${task.parentId}`}</span>}
          {task.blockedBy.length > 0 && <span className="blocked-label">Blocked by {task.blockedBy.map((id) => allTasks.find((candidate) => candidate.id === id)?.title ?? `#${id}`).join(', ')}</span>}
          {task.blocks.length > 0 && <span>Blocks {task.blocks.map((id) => allTasks.find((candidate) => candidate.id === id)?.title ?? `#${id}`).join(', ')}</span>}
          {task.recurrenceActive && <span>Repeats {task.recurrenceRule}{task.recurrenceInterval > 1 ? ` × ${task.recurrenceInterval}` : ''}</span>}
        </div>
      </div>
      <div className="task-actions">
        <button aria-label={`Edit ${task.title}`} onClick={() => onEdit(task)}>Edit</button>
        <button aria-label={`View history for ${task.title}`} onClick={() => onHistory(task)}>History</button>
        {!archived && <>
          <form onSubmit={(event) => event.preventDefault()}>
            <select
              name="status"
              value={task.status}
              aria-label={`Status for ${task.title}`}
              onChange={(event) => onStatus(task, event.target.value as Task['status'])}
            >
              {statuses.map((status) => <option key={status} disabled={status === 'In-Progress' && task.blockedBy.some((id) => allTasks.find((candidate) => candidate.id === id)?.status !== 'Complete')}>{status}</option>)}
            </select>
          </form>
          {task.recurrenceActive && task.seriesId && <form action={endSeriesAction}>
            <input type="hidden" name="seriesId" value={task.seriesId} />
            <button aria-label={`End recurrence for ${task.title}`}>End series</button>
          </form>}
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

function KanbanCard({ task, today, onEdit, onHistory, onStatus }: {
  task: Task;
  today: string;
  onEdit: (task: Task) => void;
  onHistory: (task: Task) => void;
  onStatus: (task: Task, status: Task['status']) => void;
}) {
  const index = statuses.indexOf(task.status);
  const move = (status: Task['status']) => onStatus(task, status);
  return (
    <article
      className={`kanban-card ${today && isOverdue(task, today) ? 'overdue' : ''}`}
      draggable
      onDragStart={(event) => {
        event.dataTransfer.effectAllowed = 'move';
        event.dataTransfer.setData('application/x-focusboard-task', String(task.id));
      }}
    >
      <div className="kanban-card-head">
        <span className={`priority p-${task.priority.toLowerCase()}`}>{task.priority}</span>
        <span className="effort">{task.effort}pt</span>
      </div>
      <h3>{task.title}</h3>
      <p>{task.description || 'No description'}</p>
      <div className="task-meta">
        <span className={today && isOverdue(task, today) ? 'due-late' : ''}>
          {today && isOverdue(task, today) ? 'Overdue · ' : 'Due '}{formatDate(task.dueDate)}
        </span>
        {task.tags.slice(0, 3).map((tag) => <span className="tag" style={{ '--tag': tag.color } as React.CSSProperties} key={tag.id}>{tag.name}</span>)}
      </div>
      <div className="kanban-actions">
        {index > 0 && <button aria-label={`Move ${task.title} to ${statuses[index - 1]}`} onClick={() => move(statuses[index - 1])}>Move left</button>}
        {index < statuses.length - 1 && <button aria-label={`Move ${task.title} to ${statuses[index + 1]}`} onClick={() => move(statuses[index + 1])}>Move right</button>}
        <button onClick={() => onEdit(task)}>Edit</button>
        <button onClick={() => onHistory(task)}>History</button>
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
              <span aria-hidden="true">to</span>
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
    { label: 'Go to Kanban board', action: () => onView('Board') },
    { label: 'Switch to calendar', action: () => onView('Calendar') },
    { label: 'Go to Timeline', action: () => onView('Timeline') },
    { label: 'Go to Today', action: () => onView('Today') },
    { label: 'Go to Archive', action: () => onView('Archive') },
    { label: 'Go to Projects', action: () => onView('Projects') },
    { label: 'Go to Activity', action: () => onView('Activity') },
    { label: 'Go to Statistics', action: () => onView('Statistics') },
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
              <span className="palette-label"><Icon name={item.kind === 'Command' ? 'command' : 'task'} />{item.label}</span><small>{item.kind}</small>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

export default function Workspace({ tasks, archived, tags, projects, views, activity, statistics, totalTasks, page, pageSize, settings }: WorkspaceProps) {
  const [view, setView] = useState<View>('Tasks');
  const [editor, setEditor] = useState<Editor>(null);
  const [historyTask, setHistoryTask] = useState<Task | null>(null);
  const [query, setQuery] = useState('');
  const [filterQuery, setFilterQuery] = useState('');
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
  const [statusNotice, setStatusNotice] = useState('');
  const [, startTransition] = useTransition();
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
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        startTransition(() => void (event.shiftKey ? redoAction() : undoAction()));
        return;
      }
      if (event.key === 'Escape') {
        setPalette(false); setHelp(false); setEditor(null); setHistoryTask(null); return;
      }
      if (!isTyping(event.target) && event.key === '?') { event.preventDefault(); setHelp(true); }
      if (!isTyping(event.target) && event.key.toLowerCase() === 'n') { event.preventDefault(); setEditor('new'); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [startTransition]);

  const parsedFilter = useMemo(() => parseFilterQuery(filterQuery), [filterQuery]);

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
    if (filterQuery.trim()) result = result.filter((task) => parsedFilter.matches(task, today));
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
  }, [archived, effortFilter, filterQuery, order, parsedFilter, priorityFilter, projectFilter, query, searchHits, sort, tagFilter, tasks, today, view]);

  const nav = (target: View, icon: IconName) => (
    <button className={view === target ? 'nav active' : 'nav'} onClick={() => setView(target)}>
      <Icon name={icon} /><span>{target}</span>
    </button>
  );
  const setAppearance = (key: 'theme' | 'density', value: string) => {
    if (key === 'theme') setTheme(value); else setDensity(value);
    const form = new FormData(); form.set('key', key); form.set('value', value);
    startTransition(() => void settingsAction(form));
  };
  const changeStatus = (task: Task, status: Task['status']) => {
    if (status === task.status) return;
    setStatusNotice('');
    const form = new FormData();
    form.set('id', String(task.id));
    form.set('status', status);
    startTransition(async () => {
      const result = await statusTaskAction(form);
      if (!result.ok) setStatusNotice(result.error);
    });
  };
  const title = projectFilter !== ''
    ? projects.find((project) => project.id === projectFilter)?.name ?? 'Project tasks'
    : view === 'Tasks' ? 'All tasks' : view;

  return (
    <div className="app-shell">
      <aside>
        <div className="brand"><span className="brand-mark"><Icon name="check" /></span><span>Focusboard<small>COMS3011A · LAB 2</small></span></div>
        <nav aria-label="Main navigation">
          {nav('Today', 'clock')}{nav('Tasks', 'tasks')}{nav('Board', 'board')}{nav('Calendar', 'calendar')}
          {nav('Timeline', 'timeline')}{nav('Projects', 'folder')}{nav('Archive', 'archive')}
          {nav('Activity', 'activity')}{nav('Statistics', 'statistics')}{nav('Settings', 'settings')}
        </nav>
        <div className="side-note"><b>{totalTasks}</b><span>active tasks</span></div>
        <button className="shortcut" onClick={() => setHelp(true)}><Icon name="keyboard" /> Shortcuts <kbd>?</kbd></button>
      </aside>
      <main>
        <header>
          <div><p className="eyebrow">WORKSPACE / {view.toUpperCase()}</p><h1>{title}</h1></div>
          <div className="header-actions">
            <button onClick={() => startTransition(() => void undoAction())} aria-label="Undo last change">Undo</button>
            <button onClick={() => startTransition(() => void redoAction())} aria-label="Redo last undone change">Redo</button>
            <button onClick={() => setPalette(true)}><span className="key-label">Ctrl/Cmd K</span> <span>Command palette</span></button>
            <button className="primary" onClick={() => setEditor('new')}><Icon name="plus" /> New task</button>
          </div>
        </header>
        {statusNotice && <div className="status-notice" role="alert">
          <span>{statusNotice}</span>
          <button onClick={() => setStatusNotice('')} aria-label="Dismiss status message">Dismiss</button>
        </div>}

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
        ) : view === 'Calendar' ? (
          <CalendarView tasks={displayed} today={today || dateKey(Date.now())} />
        ) : view === 'Timeline' ? (
          <TimelineView tasks={displayed} today={today || dateKey(Date.now())} />
        ) : view === 'Statistics' ? (
          <StatisticsView statistics={statistics} />
        ) : <>
          <QuickAdd today={today || dateKey(Date.now())} />
          <section className="toolbar">
            <label className="search"><Icon name="search" /><span className="sr-only">Search tasks with FTS5</span>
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
            <label className="query-filter">Filter query
              <input value={filterQuery} onChange={(event) => setFilterQuery(event.target.value)}
                placeholder="is:overdue tag:reading OR topic:algorithms" aria-invalid={Boolean(parsedFilter.error)} />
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
          {parsedFilter.error && <p className="query-error" role="alert">{parsedFilter.error}</p>}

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
          {view === 'Board' ? <div className="kanban-board">
            {statuses.map((status) => {
              const columnTasks = displayed.filter((task) => task.status === status);
              return <section
                className={`kanban-column column-${status.toLowerCase().replace('-', '')}`}
                key={status}
                aria-label={`${status} tasks`}
                onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
                onDrop={(event) => {
                  event.preventDefault();
                  const id = Number(event.dataTransfer.getData('application/x-focusboard-task'));
                  if (!Number.isInteger(id) || id < 1) return;
                  const form = new FormData(); form.set('id', String(id)); form.set('status', status);
                  const task = allTasks.find((candidate) => candidate.id === id);
                  if (task) changeStatus(task, status);
                }}
              >
                <header className="kanban-column-head">
                  <span className={`status status-${status.toLowerCase().replace('-', '')}`}>{status}</span>
                  <b>{columnTasks.length}</b>
                </header>
                <div className="kanban-items">
                  {columnTasks.map((task) => <KanbanCard task={task} today={today} onEdit={setEditor} onHistory={setHistoryTask} onStatus={changeStatus} key={task.id} />)}
                  {!columnTasks.length && <p className="kanban-empty">Drop tasks here</p>}
                </div>
              </section>;
            })}
          </div> : <div className="task-list">
            {displayed.length ? displayed.map((task) => (
              <TaskCard
                task={task} today={today} archived={view === 'Archive'}
                allTasks={allTasks}
                hit={searchHits.find((hit) => hit.id === task.id)}
                onEdit={setEditor} onHistory={setHistoryTask} onStatus={changeStatus} key={task.id}
              />
            )) : <div className="empty"><div><Icon name="check" /></div><h2>{view === 'Today' ? 'Nothing actionable today' : query ? 'No search matches' : 'No tasks here'}</h2>
              <p>{view === 'Today' ? 'Future-start tasks stay out of Today until their start date.' : 'Create a task or adjust your filters.'}</p>
            </div>}
          </div>}
          {view === 'Tasks' && totalTasks > pageSize && <nav className="pagination" aria-label="Task pages">
            <button disabled={page <= 1} onClick={() => { window.location.href = `/?page=${page - 1}`; }}>Previous page</button>
            <span>Page {page} of {Math.ceil(totalTasks / pageSize)}</span>
            <button disabled={page * pageSize >= totalTasks} onClick={() => { window.location.href = `/?page=${page + 1}`; }}>Next page</button>
          </nav>}
        </>}

        {editor && <div className="modal-backdrop" onMouseDown={(event) => event.currentTarget === event.target && setEditor(null)}>
          <section className="modal" role="dialog" aria-modal="true" aria-labelledby="task-form-title">
            <button className="close" onClick={() => setEditor(null)} aria-label="Close task form">×</button>
            <h2 id="task-form-title">{editor === 'new' ? 'New task' : 'Edit task'}</h2>
            <TaskForm task={editor === 'new' ? undefined : editor} projects={projects} tags={tags} tasks={tasks} today={today || dateKey(Date.now())} onDone={() => setEditor(null)} />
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
            <p><kbd>Ctrl/Cmd K</kbd> Open command palette</p><p><kbd>N</kbd> Create a task</p>
            <p><kbd>Ctrl/Cmd Z</kbd> Undo</p><p><kbd>Ctrl/Cmd Shift Z</kbd> Redo</p>
            <p><kbd>?</kbd> Show this reference</p><p><kbd>Esc</kbd> Close dialogs</p>
            <p>Use <kbd>Tab</kbd>, arrow keys, and <kbd>Enter</kbd> for every workflow.</p>
          </section>
        </div>}
      </main>
    </div>
  );
}
