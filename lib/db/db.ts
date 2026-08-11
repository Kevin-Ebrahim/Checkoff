import { DatabaseSync } from 'node:sqlite';
import { legacyMigrations, schema } from './schema';

export function createDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  initializeDatabase(db);
  return db;
}

export function initializeDatabase(db: DatabaseSync): void {
  // Create referenced tables before migrating the original tasks table.
  db.exec('CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT \'\', created_at INTEGER NOT NULL)');

  const hasTasks = Boolean(
    db.prepare("SELECT 1 FROM sqlite_schema WHERE type = 'table' AND name = 'tasks'").get(),
  );

  // Existing Lab 1 databases need their columns before schema creates indexes
  // that refer to those columns. Fresh databases receive them from schema.
  if (hasTasks) {
    const columns = new Set(
      (db.prepare('PRAGMA table_info(tasks)').all() as { name: string }[]).map(
        (column) => column.name,
      ),
    );
    for (const migration of legacyMigrations) {
      const column = migration.match(/ADD COLUMN (\w+)/)?.[1];
      if (column && !columns.has(column)) db.exec(migration);
    }
  }

  db.exec(schema);
  const migrationRows = [
    [1, 'initial task schema'],
    [2, 'tags projects activity and FTS'],
    [3, 'subtasks dependencies recurrence and undo'],
  ] as const;
  const recordMigration = db.prepare(`
    INSERT OR IGNORE INTO schema_migrations(version, name, applied_at) VALUES (?, ?, ?)
  `);
  for (const [version, name] of migrationRows) recordMigration.run(version, name, Date.now());
  db.exec(`
    INSERT OR IGNORE INTO undo_state(activity_id, undone, generated)
    SELECT id, 0, 0 FROM activity;
  `);
  db.exec(`
    INSERT INTO tasks_fts(rowid, title, description) SELECT id, title, description FROM tasks
    WHERE id NOT IN (SELECT rowid FROM tasks_fts);
  `);
  db.exec('PRAGMA foreign_keys = ON');
}

let appDb: DatabaseSync | undefined;
export function getAppDatabase(): DatabaseSync {
  if (!appDb) appDb = createDatabase(process.env.DATABASE_URL ?? './tasks.sqlite');
  return appDb;
}
