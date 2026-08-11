import { DatabaseSync } from 'node:sqlite';
import { schema } from './schema';

export function createDatabase(path: string): DatabaseSync {
  const db = new DatabaseSync(path);
  db.exec(schema);
  return db;
}

let appDb: DatabaseSync | undefined;

export function getAppDatabase(): DatabaseSync {
  if (!appDb) {
    const path = process.env.DATABASE_URL ?? './tasks.sqlite';
    appDb = createDatabase(path);
  }
  return appDb;
}
