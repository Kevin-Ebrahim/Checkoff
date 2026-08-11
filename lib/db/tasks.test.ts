import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createDatabase, initializeDatabase } from './db';
import { isOverdue, listTodayTasks, parseDateInput } from '../dates';
import {
  archiveTask,
  createProject,
  createTag,
  createTask,
  getActivity,
  getTaskById,
  listTasks,
  listProjects,
  saveView,
  listViews,
  searchTasks,
  updateTask,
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
});
