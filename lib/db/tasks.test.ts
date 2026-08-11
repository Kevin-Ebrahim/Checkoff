import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase, initializeDatabase } from './db';
import { isOverdue, listTodayTasks, parseDateInput } from '../dates';
import { parseQuickAdd } from '../quick-add';
import { parseFilterQuery } from '../filter-query';
import { redoLast, undoLast } from './advanced';
import {
  archiveTask,
  createProject,
  createTag,
  createTask,
  deleteTag,
  deleteView,
  getActivity,
  getSetting,
  getTaskById,
  listTags,
  listTasks,
  listProjects,
  saveView,
  setSetting,
  snoozeTask,
  listViews,
  searchTasks,
  updateTag,
  updateTask,
  setTaskDependencies,
  getIncompleteBlockers,
} from './tasks';

describe('tasks data layer', () => {
  it('migrates the original Lab 1 tasks table before creating new indexes', () => {
    const db = new DatabaseSync(':memory:');
    db.exec(`
      CREATE TABLE tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        due_date INTEGER NOT NULL,
        topic TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Todo',
        archived INTEGER NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      INSERT INTO tasks
        (title, description, due_date, topic, status, archived, created_at, updated_at)
      VALUES ('Existing task', '', 1893456000000, 'SDP', 'Todo', 0, 1, 1);
    `);

    initializeDatabase(db);

    const columns = (db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[])
      .map((column) => column.name);
    assert.ok(columns.includes('priority'));
    assert.ok(columns.includes('effort'));
    assert.ok(columns.includes('start_date'));
    assert.equal(listTasks(db)[0].title, 'Existing task');
  });

  it('creates and reads a task', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, {
      title: 'Plan foundation',
      description: 'Lay out the first slice',
      dueDate: 1893456000000,
      topic: 'SDP',
      status: 'Todo',
    });

    assert.ok(task.id);
    assert.equal(task.archived, false);

    const found = getTaskById(db, task.id);
    assert.equal(found?.title, 'Plan foundation');
  });

  it('lists active tasks sorted by due date', () => {
    const db = createDatabase(':memory:');
    const now = Date.now();
    const soon = now + 1000;
    const later = now + 86400000;

    createTask(db, {
      title: 'Later',
      description: '',
      dueDate: later,
      topic: 'A',
      status: 'Todo',
    });
    createTask(db, {
      title: 'Soon',
      description: '',
      dueDate: soon,
      topic: 'B',
      status: 'Todo',
    });

    const tasks = listTasks(db, { sortBy: 'dueDate', order: 'asc' });
    assert.equal(tasks[0].title, 'Soon');
    assert.equal(tasks[1].title, 'Later');
  });

  it('updates a task', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, {
      title: 'Old',
      description: '',
      dueDate: Date.now(),
      topic: '',
      status: 'Todo',
    });

    const updated = updateTask(db, task.id, {
      title: 'New',
      status: 'In-Progress',
    });

    assert.equal(updated?.title, 'New');
    assert.equal(updated?.status, 'In-Progress');
  });

  it('archives a task without deleting it', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, {
      title: 'Done',
      description: '',
      dueDate: Date.now(),
      topic: '',
      status: 'Complete',
    });

    archiveTask(db, task.id);

    assert.equal(listTasks(db, { archived: false }).length, 0);
    const archived = listTasks(db, { archived: true });
    assert.equal(archived.length, 1);
    assert.equal(archived[0].archived, true);
    assert.equal(archived[0].id, task.id);
  });

  it('rejects an invalid status at the database level', () => {
    const db = createDatabase(':memory:');
    assert.throws(
      () =>
        createTask(db, {
          title: 'Bad',
          description: '',
          dueDate: Date.now(),
          topic: '',
          status: 'Done' as never,
        }),
      /CHECK constraint failed/,
    );
  });

  it('filters by the intersection of two tags and loads relations without per-task logic', () => {
    const db = createDatabase(':memory:');
    const red = createTag(db, 'urgent', '#f00');
    const blue = createTag(db, 'lab', '#00f');
    createTask(db, { title: 'Both', dueDate: Date.now(), tagIds: [red.id, blue.id] });
    createTask(db, { title: 'Only one', dueDate: Date.now(), tagIds: [red.id] });
    assert.deepEqual(listTasks(db, { tagIds: [red.id, blue.id] }).map((t) => t.title), ['Both']);
  });

  it('keeps FTS current after editing and calculates project completion', () => {
    const db = createDatabase(':memory:');
    const project = createProject(db, 'Lab', 'work');
    const first = createTask(db, { title: 'Old phrase', dueDate: Date.now(), projectId: project.id });
    createTask(db, { title: 'Finished', dueDate: Date.now(), projectId: project.id, status: 'Complete' });
    assert.equal(searchTasks(db, '"Old"*').length, 1);
    updateTask(db, first.id, { title: 'New phrase' });
    assert.equal(searchTasks(db, '"Old"*').length, 0);
    assert.equal(searchTasks(db, '"New"*').length, 1);
    assert.equal(listProjects(db)[0].completion, 50);
  });

  it('records mutation history and persists saved views', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, { title: 'History', dueDate: Date.now() });
    updateTask(db, task.id, { title: 'Changed', status: 'In-Progress' });
    archiveTask(db, task.id);
    const events = getActivity(db, task.id);
    assert.deepEqual(events.map((e) => e.kind), ['archive', 'edit', 'create']);
    saveView(db, 'Urgent', { priority: 'P0', sort: 'dueDate' });
    assert.equal(JSON.parse(listViews(db)[0].configuration).priority, 'P0');
  });

  it('derives overdue and keeps future-start tasks out of Today', () => {
    const db = createDatabase(':memory:');
    const today = '2030-01-10';
    const overdue = createTask(db, { title: 'Overdue', dueDate: parseDateInput('2030-01-09')! });
    createTask(db, {
      title: 'Future start', dueDate: parseDateInput('2030-01-10')!,
      startDate: parseDateInput('2030-01-11')!,
    });
    const inProgress = createTask(db, {
      title: 'In progress', dueDate: parseDateInput('2030-01-20')!, status: 'In-Progress',
    });
    assert.equal(isOverdue(overdue, today), true);
    assert.deepEqual(listTodayTasks(listTasks(db), today).map((task) => task.id), [overdue.id, inProgress.id]);
  });

  it('sorts stably by priority followed by due date', () => {
    const db = createDatabase(':memory:');
    createTask(db, { title: 'P1 later', dueDate: 200, priority: 'P1' });
    createTask(db, { title: 'P0', dueDate: 300, priority: 'P0' });
    createTask(db, { title: 'P1 sooner', dueDate: 100, priority: 'P1' });
    assert.deepEqual(
      listTasks(db, { sortBy: 'priority' }).map((task) => task.title),
      ['P0', 'P1 sooner', 'P1 later'],
    );
  });

  it('renames and deletes shared tag rows', () => {
    const db = createDatabase(':memory:');
    const tag = createTag(db, 'old name', '#111111');
    const task = createTask(db, { title: 'Tagged', dueDate: Date.now(), tagIds: [tag.id] });
    updateTag(db, tag.id, 'new name', '#222222');
    assert.equal(getTaskById(db, task.id)?.tags[0].name, 'new name');
    deleteTag(db, tag.id);
    assert.equal(listTags(db).length, 0);
    assert.equal(getTaskById(db, task.id)?.tags.length, 0);
  });

  it('ranks useful multi-word FTS results and highlights matches', () => {
    const db = createDatabase(':memory:');
    createTask(db, {
      title: 'Concurrency research',
      description: 'Review concurrency notes for the research report',
      dueDate: Date.now(),
    });
    createTask(db, { title: 'Unrelated meeting', description: 'Agenda', dueDate: Date.now() });
    const hits = searchTasks(db, 'concurrency research');
    assert.equal(hits.length, 1);
    assert.match(`${hits[0].highlightedTitle} ${hits[0].snippet}`, /⟦/);
  });

  it('records dedicated status changes and snooze history', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, { title: 'Workflow', dueDate: parseDateInput('2030-01-12')! });
    updateTask(db, task.id, { status: 'In-Progress' });
    const snoozed = snoozeTask(db, task.id, 2, '2030-01-10');
    assert.equal(snoozed?.startDate, parseDateInput('2030-01-12'));
    assert.deepEqual(getActivity(db, task.id).slice(0, 2).map((event) => event.kind), ['edit', 'status']);
  });

  it('persists appearance settings and deletes saved views', () => {
    const db = createDatabase(':memory:');
    setSetting(db, 'theme', 'dark');
    assert.equal(getSetting(db, 'theme'), 'dark');
    const view = saveView(db, 'Focus', { effort: 3 });
    deleteView(db, view.id);
    assert.equal(listViews(db).length, 0);
  });

  it('derives recursive progress for a three-level subtask tree and cascades archive', () => {
    const db = createDatabase(':memory:');
    const root = createTask(db, { title: 'Root', dueDate: Date.now() });
    const child = createTask(db, { title: 'Child', dueDate: Date.now(), parentId: root.id });
    const leaf = createTask(db, { title: 'Leaf', dueDate: Date.now(), parentId: child.id });
    updateTask(db, leaf.id, { status: 'Complete' });
    assert.equal(getTaskById(db, root.id)?.childProgress, 50);
    archiveTask(db, root.id);
    assert.equal(listTasks(db, { archived: true }).length, 3);
  });

  it('rejects a named dependency cycle and visibly unblocks after completion', () => {
    const db = createDatabase(':memory:');
    const a = createTask(db, { title: 'A', dueDate: Date.now() });
    const b = createTask(db, { title: 'B', dueDate: Date.now() });
    const c = createTask(db, { title: 'C', dueDate: Date.now() });
    setTaskDependencies(db, b.id, [a.id]);
    setTaskDependencies(db, c.id, [b.id]);
    assert.throws(() => setTaskDependencies(db, a.id, [c.id]), /A → B → C → A/);
    assert.throws(() => updateTask(db, c.id, { status: 'In-Progress' }), /blocked by: B/);
    updateTask(db, b.id, { status: 'Complete' });
    assert.equal(getIncompleteBlockers(db, c.id).length, 0);
  });

  it('recurs sensibly from January 31 into February and preserves the completed instance', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, {
      title: 'Month end', dueDate: parseDateInput('2027-01-31')!,
      recurrenceRule: 'monthly', recurrenceActive: true,
    });
    updateTask(db, task.id, { status: 'Complete' });
    const series = listTasks(db).filter((candidate) => candidate.seriesId === task.seriesId);
    assert.equal(series.length, 2);
    assert.equal(series.find((candidate) => candidate.status === 'Todo')?.dueDate, parseDateInput('2027-02-28'));
    assert.ok(series.some((candidate) => candidate.status === 'Complete'));
  });

  it('parses relative quick-add phrasings and reports malformed filter tokens', () => {
    const now = new Date('2026-08-10T12:00:00Z');
    assert.equal(new Date(parseQuickAdd('Report tomorrow', now).dueDate).toISOString().slice(0, 10), '2026-08-11');
    assert.equal(new Date(parseQuickAdd('Report in 3 days', now).dueDate).toISOString().slice(0, 10), '2026-08-13');
    const friday = parseQuickAdd('Submit next friday #coms !p1 every week', now);
    assert.equal(new Date(friday.dueDate).toISOString().slice(0, 10), '2026-08-14');
    assert.equal(friday.topic, 'coms'); assert.equal(friday.priority, 'P1'); assert.equal(friday.recurrenceRule, 'weekly');
    assert.match(parseFilterQuery('nonsense:value').error ?? '', /nonsense:value/);
    const db = createDatabase(':memory:');
    const overdue = createTask(db, { title: 'Old', dueDate: parseDateInput('2026-08-01')! });
    assert.ok(parseFilterQuery('is:overdue OR topic:algorithms').matches(overdue, '2026-08-10'));
  });

  it('undoes and redoes five persisted mixed operations in order', () => {
    const db = createDatabase(':memory:');
    const task = createTask(db, { title: 'One', dueDate: Date.now() });
    updateTask(db, task.id, { title: 'Two' });
    updateTask(db, task.id, { status: 'In-Progress' });
    updateTask(db, task.id, { topic: 'Lab' });
    archiveTask(db, task.id);
    for (let count = 0; count < 5; count += 1) assert.ok(undoLast(db));
    assert.equal(getTaskById(db, task.id)?.archived, true);
    for (let count = 0; count < 5; count += 1) assert.ok(redoLast(db));
    const restored = getTaskById(db, task.id)!;
    assert.equal(restored.title, 'Two'); assert.equal(restored.status, 'In-Progress');
    assert.equal(restored.topic, 'Lab'); assert.equal(restored.archived, true);
  });
});
