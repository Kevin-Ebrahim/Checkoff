import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createDatabase } from './db';
import {
  archiveTask,
  createTask,
  getTaskById,
  listTasks,
  updateTask,
} from './tasks';

describe('tasks data layer', () => {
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
});
