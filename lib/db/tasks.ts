import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import { dateKey, snoozedDate } from '../dates';

export type Status = 'Todo' | 'In-Progress' | 'Complete';
export type Priority = 'P0' | 'P1' | 'P2' | 'P3';
export type SortKey = 'topic' | 'status' | 'dueDate' | 'priority' | 'effort';

export interface Tag { id: number; name: string; color: string }
export interface Project { id: number; name: string; description: string; completion: number }
export interface Task {
  id: number;
  title: string;
  description: string;
  dueDate: number;
  startDate: number | null;
  topic: string;
  status: Status;
  priority: Priority;
  effort: number;
  projectId: number | null;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
  tags: Tag[];
}
export interface CreateTaskInput {
  title: string;
  description?: string;
  dueDate: number;
  startDate?: number | null;
  topic?: string;
  status?: Status;
  priority?: Priority;
  effort?: number;
  projectId?: number | null;
  tagIds?: number[];
}
export type UpdateTaskInput = Partial<Omit<CreateTaskInput, 'tagIds'>> & { tagIds?: number[] };
export interface ActivityEvent {
  id: number;
  taskId: number;
  kind: 'create' | 'edit' | 'status' | 'archive';
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  createdAt: number;
}
export interface SavedView { id: number; name: string; configuration: string; createdAt: number }
export interface SearchHit { id: number; highlightedTitle: string; snippet: string; rank: number }

const sortColumns: Record<SortKey, string> = {
  topic: 't.topic',
  status: "CASE t.status WHEN 'Todo' THEN 0 WHEN 'In-Progress' THEN 1 ELSE 2 END",
  dueDate: 't.due_date',
  priority: "CASE t.priority WHEN 'P0' THEN 0 WHEN 'P1' THEN 1 WHEN 'P2' THEN 2 ELSE 3 END",
  effort: 't.effort',
};

function mapTask(row: Record<string, unknown>, tags: Tag[] = []): Task {
  return {
    id: row.id as number,
    title: row.title as string,
    description: row.description as string,
    dueDate: row.due_date as number,
    startDate: (row.start_date as number | null) ?? null,
    topic: row.topic as string,
    status: row.status as Status,
    priority: row.priority as Priority,
    effort: row.effort as number,
    projectId: (row.project_id as number | null) ?? null,
    archived: Boolean(row.archived),
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
    tags,
  };
}

function validate(input: CreateTaskInput | UpdateTaskInput): void {
  if (input.title !== undefined && !input.title.trim()) throw new Error('Title is required');
  if (input.effort !== undefined && (!Number.isInteger(input.effort) || input.effort < 1)) {
    throw new Error('Effort must be a positive integer');
  }
}

function snapshot(task: Task): Record<string, unknown> {
  return {
    title: task.title,
    description: task.description,
    dueDate: task.dueDate,
    startDate: task.startDate,
    topic: task.topic,
    status: task.status,
    priority: task.priority,
    effort: task.effort,
    projectId: task.projectId,
    tagIds: task.tags.map((tag) => tag.id),
    archived: task.archived,
  };
}

function recordActivity(
  db: DatabaseSync,
  taskId: number,
  kind: ActivityEvent['kind'],
  previousValues: Record<string, unknown>,
  newValues: Record<string, unknown>,
): void {
  db.prepare(`
    INSERT INTO activity(task_id, kind, previous_values, new_values, created_at)
    VALUES (?, ?, ?, ?, ?)
  `).run(taskId, kind, JSON.stringify(previousValues), JSON.stringify(newValues), Date.now());
}

function taskTags(db: DatabaseSync, taskId: number): Tag[] {
  const rows = db.prepare(`
    SELECT tags.id, tags.name, tags.color
    FROM tags JOIN task_tags ON task_tags.tag_id = tags.id
    WHERE task_tags.task_id = ? ORDER BY tags.name
  `).all(taskId) as unknown as Tag[];
  return rows.map((row) => ({ id: row.id, name: row.name, color: row.color }));
}

export function createTask(db: DatabaseSync, input: CreateTaskInput): Task {
  validate(input);
  const now = Date.now();
  const ownsTransaction = !db.isTransaction;
  if (ownsTransaction) db.exec('BEGIN');
  try {
    const row = db.prepare(`
      INSERT INTO tasks(
        title, description, due_date, start_date, topic, status, priority,
        effort, project_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *
    `).get(
      input.title.trim(), input.description ?? '', input.dueDate, input.startDate ?? null,
      input.topic ?? '', input.status ?? 'Todo', input.priority ?? 'P2', input.effort ?? 1,
      input.projectId ?? null, now, now,
    ) as unknown as Record<string, unknown>;
    const id = row.id as number;
    db.prepare('INSERT INTO tasks_fts(rowid, title, description) VALUES (?, ?, ?)')
      .run(id, row.title as string, row.description as string);
    setTaskTags(db, id, input.tagIds ?? []);
    const task = mapTask(row, taskTags(db, id));
    recordActivity(db, id, 'create', {}, snapshot(task));
    if (ownsTransaction) db.exec('COMMIT');
    return task;
  } catch (error) {
    if (ownsTransaction && db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function getTaskById(db: DatabaseSync, id: number): Task | undefined {
  const row = db.prepare('SELECT * FROM tasks WHERE id = ?').get(id) as
    | Record<string, unknown>
    | undefined;
  return row ? mapTask(row, taskTags(db, id)) : undefined;
}

export function listTasks(
  db: DatabaseSync,
  options: {
    archived?: boolean;
    sortBy?: SortKey;
    order?: 'asc' | 'desc';
    tagIds?: number[];
    priority?: Priority;
    effort?: number;
    projectId?: number;
    search?: string;
    limit?: number;
    offset?: number;
  } = {},
): Task[] {
  const where = ['t.archived = ?'];
  const values: SQLInputValue[] = [Number(options.archived ?? false)];
  if (options.priority) { where.push('t.priority = ?'); values.push(options.priority); }
  if (options.effort) { where.push('t.effort = ?'); values.push(options.effort); }
  if (options.projectId !== undefined) {
    where.push('t.project_id = ?');
    values.push(options.projectId);
  }
  if (options.tagIds?.length) {
    where.push(`t.id IN (
      SELECT task_id FROM task_tags
      WHERE tag_id IN (${options.tagIds.map(() => '?').join(',')})
      GROUP BY task_id HAVING COUNT(DISTINCT tag_id) = ?
    )`);
    values.push(...options.tagIds, options.tagIds.length);
  }
  if (options.search?.trim()) {
    where.push('t.id IN (SELECT rowid FROM tasks_fts WHERE tasks_fts MATCH ?)');
    values.push(buildFtsQuery(options.search));
  }
  const order = options.order === 'desc' ? 'DESC' : 'ASC';
  const sort = sortColumns[options.sortBy ?? 'dueDate'];
  const limit = Math.min(Math.max(options.limit ?? 10_000, 1), 10_000);
  const offset = Math.max(options.offset ?? 0, 0);
  const rows = db.prepare(`
    SELECT t.* FROM tasks t WHERE ${where.join(' AND ')}
    ORDER BY ${sort} ${order}, t.due_date ASC, t.id ASC LIMIT ? OFFSET ?
  `).all(...values, limit, offset) as unknown as Record<string, unknown>[];
  const ids = rows.map((row) => row.id as number);
  if (!ids.length) return [];
  const relations = db.prepare(`
    SELECT task_tags.task_id, tags.id, tags.name, tags.color
    FROM task_tags JOIN tags ON tags.id = task_tags.tag_id
    WHERE task_tags.task_id IN (${ids.map(() => '?').join(',')})
    ORDER BY tags.name
  `).all(...ids) as unknown as (Tag & { task_id: number })[];
  const tagsByTask = new Map<number, Tag[]>();
  for (const relation of relations) {
    const tags = tagsByTask.get(relation.task_id) ?? [];
    tags.push({ id: relation.id, name: relation.name, color: relation.color });
    tagsByTask.set(relation.task_id, tags);
  }
  return rows.map((row) => mapTask(row, tagsByTask.get(row.id as number) ?? []));
}

export function updateTask(db: DatabaseSync, id: number, input: UpdateTaskInput): Task | undefined {
  validate(input);
  const previous = getTaskById(db, id);
  if (!previous) return undefined;
  const sets: string[] = [];
  const values: SQLInputValue[] = [];
  const fields = [
    ['title', 'title'], ['description', 'description'], ['dueDate', 'due_date'],
    ['startDate', 'start_date'], ['topic', 'topic'], ['status', 'status'],
    ['priority', 'priority'], ['effort', 'effort'], ['projectId', 'project_id'],
  ] as const;
  for (const [key, column] of fields) {
    if (input[key] !== undefined) { sets.push(`${column} = ?`); values.push(input[key] as SQLInputValue); }
  }
  if (!sets.length && input.tagIds === undefined) return previous;

  db.exec('BEGIN');
  try {
    if (sets.length) {
      sets.push('updated_at = ?');
      values.push(Date.now(), id);
      (db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run as unknown as
        (...args: SQLInputValue[]) => unknown)(...values);
      const changedText = input.title !== undefined || input.description !== undefined;
      if (changedText) {
        const current = getTaskById(db, id)!;
        db.prepare("INSERT INTO tasks_fts(tasks_fts, rowid, title, description) VALUES ('delete', ?, ?, ?)")
          .run(id, previous.title, previous.description);
        db.prepare('INSERT INTO tasks_fts(rowid, title, description) VALUES (?, ?, ?)')
          .run(id, current.title, current.description);
      }
    }
    if (input.tagIds !== undefined) setTaskTags(db, id, input.tagIds);
    const current = getTaskById(db, id)!;
    const before = snapshot(previous);
    const after = snapshot(current);
    const oldValues: Record<string, unknown> = {};
    const newValues: Record<string, unknown> = {};
    for (const key of Object.keys(after)) {
      if (JSON.stringify(before[key]) !== JSON.stringify(after[key])) {
        oldValues[key] = before[key];
        newValues[key] = after[key];
      }
    }
    if (Object.keys(newValues).length) {
      const kind = Object.keys(newValues).length === 1 && 'status' in newValues ? 'status' : 'edit';
      recordActivity(db, id, kind, oldValues, newValues);
    }
    db.exec('COMMIT');
    return current;
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function archiveTask(db: DatabaseSync, id: number): Task | undefined {
  const previous = getTaskById(db, id);
  if (!previous) return undefined;
  if (previous.archived) return previous;
  db.exec('BEGIN');
  try {
    db.prepare('UPDATE tasks SET archived = 1, updated_at = ? WHERE id = ?').run(Date.now(), id);
    recordActivity(db, id, 'archive', { archived: false }, { archived: true });
    db.exec('COMMIT');
    return getTaskById(db, id);
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function setTaskTags(db: DatabaseSync, taskId: number, tagIds: number[]): void {
  db.prepare('DELETE FROM task_tags WHERE task_id = ?').run(taskId);
  const statement = db.prepare('INSERT INTO task_tags(task_id, tag_id) VALUES (?, ?)');
  for (const tagId of [...new Set(tagIds)]) statement.run(taskId, tagId);
}

export function createTag(db: DatabaseSync, name: string, color: string): Tag {
  if (!name.trim()) throw new Error('Tag name is required');
  const row = db.prepare('INSERT INTO tags(name, color) VALUES (?, ?) RETURNING *')
    .get(name.trim(), color) as unknown as Tag;
  return { id: row.id, name: row.name, color: row.color };
}
export function listTags(db: DatabaseSync): Tag[] {
  const rows = db.prepare('SELECT id, name, color FROM tags ORDER BY name').all() as unknown as Tag[];
  return rows.map((row) => ({ id: row.id, name: row.name, color: row.color }));
}
export function updateTag(db: DatabaseSync, id: number, name: string, color: string): Tag | undefined {
  if (!name.trim()) throw new Error('Tag name is required');
  const row = db.prepare('UPDATE tags SET name = ?, color = ? WHERE id = ? RETURNING *')
    .get(name.trim(), color, id) as unknown as Tag | undefined;
  return row ? { id: row.id, name: row.name, color: row.color } : undefined;
}
export function deleteTag(db: DatabaseSync, id: number): void {
  db.exec('BEGIN');
  try {
    db.prepare('DELETE FROM task_tags WHERE tag_id = ?').run(id);
    db.prepare('DELETE FROM tags WHERE id = ?').run(id);
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

export function createProject(db: DatabaseSync, name: string, description = ''): Project {
  if (!name.trim()) throw new Error('Project name is required');
  const row = db.prepare(`
    INSERT INTO projects(name, description, created_at) VALUES (?, ?, ?)
    RETURNING id, name, description
  `).get(name.trim(), description, Date.now()) as unknown as Omit<Project, 'completion'>;
  return { ...row, completion: 0 };
}
export function listProjects(db: DatabaseSync): Project[] {
  const rows = db.prepare(`
    SELECT p.id, p.name, p.description,
      COALESCE(ROUND(100.0 * SUM(CASE WHEN t.status = 'Complete' THEN 1 ELSE 0 END)
        / NULLIF(COUNT(t.id), 0), 0), 0) completion
    FROM projects p LEFT JOIN tasks t ON t.project_id = p.id AND t.archived = 0
    GROUP BY p.id ORDER BY p.name
  `).all() as unknown as Project[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    completion: Number(row.completion),
  }));
}

export function buildFtsQuery(query: string): string {
  return query.trim().split(/\s+/).map((term) => term.replace(/["*]/g, ''))
    .filter(Boolean).map((term) => `"${term}"*`).join(' AND ');
}
export function searchTasks(db: DatabaseSync, query: string): SearchHit[] {
  const expression = buildFtsQuery(query);
  if (!expression) return [];
  return db.prepare(`
    SELECT t.id,
      highlight(tasks_fts, 0, '⟦', '⟧') highlightedTitle,
      snippet(tasks_fts, 1, '⟦', '⟧', '…', 18) snippet,
      bm25(tasks_fts) rank
    FROM tasks_fts JOIN tasks t ON t.id = tasks_fts.rowid
    WHERE tasks_fts MATCH ? AND t.archived = 0 ORDER BY rank, t.id
  `).all(expression) as unknown as SearchHit[];
}

export function getActivity(db: DatabaseSync, taskId?: number): ActivityEvent[] {
  const rows = db.prepare(`
    SELECT * FROM activity ${taskId === undefined ? '' : 'WHERE task_id = ?'}
    ORDER BY created_at DESC, id DESC
  `).all(...(taskId === undefined ? [] : [taskId])) as unknown as Record<string, unknown>[];
  return rows.map((row) => ({
    id: row.id as number,
    taskId: row.task_id as number,
    kind: row.kind as ActivityEvent['kind'],
    previousValues: JSON.parse(row.previous_values as string) as Record<string, unknown>,
    newValues: JSON.parse(row.new_values as string) as Record<string, unknown>,
    createdAt: row.created_at as number,
  }));
}

export function saveView(db: DatabaseSync, name: string, configuration: unknown): SavedView {
  if (!name.trim()) throw new Error('View name is required');
  return db.prepare(`
    INSERT INTO saved_views(name, configuration, created_at) VALUES (?, ?, ?)
    RETURNING id, name, configuration, created_at createdAt
  `).get(name.trim(), JSON.stringify(configuration), Date.now()) as unknown as SavedView;
}
export function listViews(db: DatabaseSync): SavedView[] {
  const rows = db.prepare(`
    SELECT id, name, configuration, created_at createdAt FROM saved_views ORDER BY name
  `).all() as unknown as SavedView[];
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    configuration: row.configuration,
    createdAt: row.createdAt,
  }));
}
export function deleteView(db: DatabaseSync, id: number): void {
  db.prepare('DELETE FROM saved_views WHERE id = ?').run(id);
}

export function getSetting(db: DatabaseSync, key: string): string | undefined {
  return (db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as
    | { value: string }
    | undefined)?.value;
}
export function setSetting(db: DatabaseSync, key: string, value: string): void {
  db.prepare(`
    INSERT INTO settings(key, value) VALUES (?, ?)
    ON CONFLICT(key) DO UPDATE SET value = excluded.value
  `).run(key, value);
}

export function snoozeTask(
  db: DatabaseSync,
  id: number,
  days = 1,
  today = dateKey(Date.now()),
): Task | undefined {
  if (!Number.isInteger(days) || days < 1) throw new Error('Snooze days must be positive');
  const task = getTaskById(db, id);
  if (!task) return undefined;
  const safeToday = /^\d{4}-\d{2}-\d{2}$/.test(today) ? today : dateKey(Date.now());
  return updateTask(db, id, { startDate: snoozedDate(task.startDate, safeToday, days) });
}
