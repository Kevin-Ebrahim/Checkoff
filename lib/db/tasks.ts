import { DatabaseSync, SQLInputValue } from 'node:sqlite';

export type Status = 'Todo' | 'In-Progress' | 'Complete';

export interface Task {
  id: number;
  title: string;
  description: string;
  dueDate: number;
  topic: string;
  status: Status;
  archived: boolean;
  createdAt: number;
  updatedAt: number;
}

export interface CreateTaskInput {
  title: string;
  description?: string;
  dueDate: number;
  topic?: string;
  status?: Status;
}

export interface UpdateTaskInput {
  title?: string;
  description?: string;
  dueDate?: number;
  topic?: string;
  status?: Status;
}

type SortKey = 'topic' | 'status' | 'dueDate';

const columnMap: Record<SortKey, string> = {
  topic: 'topic',
  status: 'status',
  dueDate: 'due_date',
};

function mapRow(row: Record<string, unknown>): Task {
  return {
    id: row.id as number,
    title: row.title as string,
    description: row.description as string,
    dueDate: row.due_date as number,
    topic: row.topic as string,
    status: row.status as Status,
    archived: Boolean(row.archived),
    createdAt: row.created_at as number,
    updatedAt: row.updated_at as number,
  };
}

export function createTask(db: DatabaseSync, input: CreateTaskInput): Task {
  const now = Date.now();
  const stmt = db.prepare(`
    INSERT INTO tasks (title, description, due_date, topic, status, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
    RETURNING *
  `);
  const row = stmt.get(
    input.title,
    input.description ?? '',
    input.dueDate,
    input.topic ?? '',
    input.status ?? 'Todo',
    now,
    now,
  ) as Record<string, unknown>;
  return mapRow(row);
}

export function getTaskById(db: DatabaseSync, id: number): Task | undefined {
  const stmt = db.prepare('SELECT * FROM tasks WHERE id = ?');
  const row = stmt.get(id) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : undefined;
}

export function listTasks(
  db: DatabaseSync,
  options: { archived?: boolean; sortBy?: SortKey; order?: 'asc' | 'desc' } = {},
): Task[] {
  const archived = options.archived ?? false;
  const sortBy = options.sortBy ?? 'dueDate';
  const order = options.order?.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
  const column = columnMap[sortBy];
  const stmt = db.prepare(
    `SELECT * FROM tasks WHERE archived = ? ORDER BY ${column} ${order}, id ASC`,
  );
  const rows = stmt.all(Number(archived)) as Record<string, unknown>[];
  return rows.map(mapRow);
}

export function updateTask(
  db: DatabaseSync,
  id: number,
  input: UpdateTaskInput,
): Task | undefined {
  const sets: string[] = [];
  const values: SQLInputValue[] = [];

  if (input.title !== undefined) {
    sets.push('title = ?');
    values.push(input.title);
  }
  if (input.description !== undefined) {
    sets.push('description = ?');
    values.push(input.description);
  }
  if (input.dueDate !== undefined) {
    sets.push('due_date = ?');
    values.push(input.dueDate);
  }
  if (input.topic !== undefined) {
    sets.push('topic = ?');
    values.push(input.topic);
  }
  if (input.status !== undefined) {
    sets.push('status = ?');
    values.push(input.status);
  }

  if (sets.length === 0) {
    return getTaskById(db, id);
  }

  sets.push('updated_at = ?');
  values.push(Date.now());
  values.push(id);

  const stmt = db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ? RETURNING *`);
  const row = stmt.get(...values) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : undefined;
}

export function archiveTask(db: DatabaseSync, id: number): Task | undefined {
  const stmt = db.prepare(
    'UPDATE tasks SET archived = 1, updated_at = ? WHERE id = ? RETURNING *',
  );
  const row = stmt.get(Date.now(), id) as Record<string, unknown> | undefined;
  return row ? mapRow(row) : undefined;
}
