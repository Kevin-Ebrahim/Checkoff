import { DatabaseSync, SQLInputValue } from 'node:sqlite';
import {
  ActivityEvent,
  getActivity,
  getTaskById,
  recordActivity,
  setTaskDependencies,
  setTaskTags,
  snapshot,
} from './tasks';

const fieldColumns: Record<string, string> = {
  title: 'title', description: 'description', dueDate: 'due_date', startDate: 'start_date',
  topic: 'topic', status: 'status', priority: 'priority', effort: 'effort', projectId: 'project_id',
  parentId: 'parent_id', recurrenceRule: 'recurrence_rule', recurrenceInterval: 'recurrence_interval',
  recurrenceActive: 'recurrence_active', seriesId: 'series_id', archived: 'archived',
};

function applyValues(db: DatabaseSync, taskId: number, values: Record<string, unknown>): void {
  const current = getTaskById(db, taskId);
  if (!current) throw new Error(`Task #${taskId} no longer exists`);
  const sets: string[] = [];
  const inputs: SQLInputValue[] = [];
  for (const [field, value] of Object.entries(values)) {
    const column = fieldColumns[field];
    if (!column) continue;
    sets.push(`${column} = ?`);
    inputs.push((typeof value === 'boolean' ? Number(value) : value) as SQLInputValue);
  }
  if (sets.length) {
    sets.push('updated_at = ?');
    inputs.push(Date.now(), taskId);
    (db.prepare(`UPDATE tasks SET ${sets.join(', ')} WHERE id = ?`).run as unknown as
      (...args: SQLInputValue[]) => unknown)(...inputs);
  }
  if (Array.isArray(values.tagIds)) setTaskTags(db, taskId, values.tagIds.map(Number));
  if (Array.isArray(values.blockerIds)) setTaskDependencies(db, taskId, values.blockerIds.map(Number));
  if ('title' in values || 'description' in values) {
    const next = getTaskById(db, taskId)!;
    db.prepare("INSERT INTO tasks_fts(tasks_fts, rowid, title, description) VALUES ('delete', ?, ?, ?)")
      .run(taskId, current.title, current.description);
    db.prepare('INSERT INTO tasks_fts(rowid, title, description) VALUES (?, ?, ?)')
      .run(taskId, next.title, next.description);
  }
}

function sourceEvent(db: DatabaseSync, redo: boolean): ActivityEvent | undefined {
  const row = db.prepare(`
    SELECT activity_id FROM undo_state
    WHERE generated = 0 AND undone = ?
    ORDER BY ${redo ? 'undone_at DESC' : 'activity_id DESC'} LIMIT 1
  `).get(Number(redo)) as { activity_id: number } | undefined;
  return row ? getActivity(db).find((event) => event.id === row.activity_id) : undefined;
}

function applyHistory(db: DatabaseSync, redo: boolean): ActivityEvent | undefined {
  const event = sourceEvent(db, redo);
  if (!event) return undefined;
  const before = getTaskById(db, event.taskId);
  if (!before) throw new Error(`Cannot ${redo ? 'redo' : 'undo'} missing task #${event.taskId}`);
  const values = redo ? event.newValues : event.previousValues;
  const effective = { ...values };
  if (event.kind === 'create') effective.archived = !redo;
  db.exec('BEGIN');
  try {
    applyValues(db, event.taskId, effective);
    const after = getTaskById(db, event.taskId)!;
    recordActivity(db, event.taskId, event.kind === 'status' ? 'status' : 'edit', snapshot(before), snapshot(after), true);
    if (redo) {
      db.prepare('UPDATE undo_state SET undone = 0, undone_at = NULL WHERE activity_id = ?').run(event.id);
    } else {
      const sequence = Number((db.prepare('SELECT COALESCE(MAX(undone_at), 0) value FROM undo_state').get() as { value: number }).value) + 1;
      db.prepare('UPDATE undo_state SET undone = 1, undone_at = ? WHERE activity_id = ?').run(sequence, event.id);
    }
    db.exec('COMMIT');
    return event;
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}

export function undoLast(db: DatabaseSync): ActivityEvent | undefined {
  return applyHistory(db, false);
}

export function redoLast(db: DatabaseSync): ActivityEvent | undefined {
  return applyHistory(db, true);
}

export interface Statistics {
  completionByDay: { day: string; count: number }[];
  activityByDay: { day: string; count: number }[];
  topicBreakdown: { topic: string; count: number }[];
  currentStreak: number;
  longestStreak: number;
}

function streaks(days: string[]): { current: number; longest: number } {
  if (!days.length) return { current: 0, longest: 0 };
  const sorted = [...new Set(days)].sort();
  let longest = 1;
  let run = 1;
  for (let index = 1; index < sorted.length; index += 1) {
    const previous = Date.parse(`${sorted[index - 1]}T00:00:00Z`);
    const current = Date.parse(`${sorted[index]}T00:00:00Z`);
    run = current - previous === 86_400_000 ? run + 1 : 1;
    longest = Math.max(longest, run);
  }
  const last = Date.parse(`${sorted.at(-1)}T00:00:00Z`);
  const today = new Date();
  const todayUtc = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  const active = todayUtc - last <= 86_400_000;
  return { current: active ? run : 0, longest };
}

export function getStatistics(db: DatabaseSync): Statistics {
  const completionByDay = db.prepare(`
    SELECT date(created_at / 1000, 'unixepoch') day, COUNT(*) count FROM activity
    WHERE json_extract(new_values, '$.status') = 'Complete' GROUP BY day ORDER BY day
  `).all() as unknown as { day: string; count: number }[];
  const activityByDay = db.prepare(`
    SELECT date(created_at / 1000, 'unixepoch') day, COUNT(*) count FROM activity
    GROUP BY day ORDER BY day DESC LIMIT 90
  `).all() as unknown as { day: string; count: number }[];
  const topicBreakdown = db.prepare(`
    SELECT COALESCE(NULLIF(topic, ''), 'Uncategorised') topic, COUNT(*) count
    FROM tasks WHERE status = 'Complete' GROUP BY topic ORDER BY count DESC
  `).all() as unknown as { topic: string; count: number }[];
  const streak = streaks(completionByDay.map((row) => row.day));
  return {
    completionByDay: completionByDay.map((row) => ({ day: row.day, count: Number(row.count) })),
    activityByDay: activityByDay.map((row) => ({ day: row.day, count: Number(row.count) })),
    topicBreakdown: topicBreakdown.map((row) => ({ topic: row.topic, count: Number(row.count) })),
    currentStreak: streak.current,
    longestStreak: streak.longest,
  };
}
