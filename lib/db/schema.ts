export const schema = `
PRAGMA journal_mode = WAL;

CREATE TABLE IF NOT EXISTS tasks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL CHECK(length(title) > 0),
  description TEXT NOT NULL DEFAULT '',
  due_date INTEGER NOT NULL,
  start_date INTEGER,
  topic TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('Todo', 'In-Progress', 'Complete')) DEFAULT 'Todo',
  priority TEXT NOT NULL DEFAULT 'P2' CHECK(priority IN ('P0', 'P1', 'P2', 'P3')),
  effort INTEGER NOT NULL DEFAULT 1 CHECK(effort > 0),
  project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL,
  parent_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  recurrence_rule TEXT CHECK(recurrence_rule IS NULL OR recurrence_rule IN ('daily', 'weekly', 'monthly', 'custom')),
  recurrence_interval INTEGER NOT NULL DEFAULT 1 CHECK(recurrence_interval > 0),
  recurrence_active INTEGER NOT NULL DEFAULT 0 CHECK(recurrence_active IN (0, 1)),
  series_id TEXT,
  archived INTEGER NOT NULL DEFAULT 0 CHECK(archived IN (0, 1)),
  created_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000),
  updated_at INTEGER NOT NULL DEFAULT (strftime('%s', 'now') * 1000)
);

CREATE TABLE IF NOT EXISTS tags (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, color TEXT NOT NULL DEFAULT '#6d7cff');
CREATE TABLE IF NOT EXISTS task_tags (task_id INTEGER NOT NULL REFERENCES tasks(id), tag_id INTEGER NOT NULL REFERENCES tags(id), PRIMARY KEY(task_id, tag_id));
CREATE TABLE IF NOT EXISTS projects (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, description TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS saved_views (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, configuration TEXT NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS activity (
  id INTEGER PRIMARY KEY AUTOINCREMENT, task_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL,
  kind TEXT NOT NULL CHECK(kind IN ('create','edit','status','archive')),
  previous_values TEXT NOT NULL DEFAULT '{}', new_values TEXT NOT NULL DEFAULT '{}', created_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS task_dependencies (
  blocker_id INTEGER NOT NULL REFERENCES tasks(id),
  blocked_id INTEGER NOT NULL REFERENCES tasks(id),
  PRIMARY KEY(blocker_id, blocked_id),
  CHECK(blocker_id <> blocked_id)
);
CREATE TABLE IF NOT EXISTS undo_state (
  activity_id INTEGER PRIMARY KEY REFERENCES activity(id),
  undone INTEGER NOT NULL DEFAULT 0 CHECK(undone IN (0, 1)),
  generated INTEGER NOT NULL DEFAULT 0 CHECK(generated IN (0, 1)),
  undone_at INTEGER
);
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at INTEGER NOT NULL
);
CREATE VIRTUAL TABLE IF NOT EXISTS tasks_fts USING fts5(title, description, content='tasks', content_rowid='id');

CREATE INDEX IF NOT EXISTS idx_tasks_archived ON tasks(archived);
CREATE INDEX IF NOT EXISTS idx_tasks_topic ON tasks(topic);
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority);
CREATE INDEX IF NOT EXISTS idx_tasks_start_date ON tasks(start_date);
CREATE INDEX IF NOT EXISTS idx_tasks_project ON tasks(project_id);
CREATE INDEX IF NOT EXISTS idx_tasks_parent ON tasks(parent_id);
CREATE INDEX IF NOT EXISTS idx_tasks_series ON tasks(series_id);
CREATE INDEX IF NOT EXISTS idx_dependencies_blocked ON task_dependencies(blocked_id);
CREATE INDEX IF NOT EXISTS idx_activity_task ON activity(task_id, created_at);
CREATE INDEX IF NOT EXISTS idx_activity_newest ON activity(created_at);
`;

export const legacyMigrations = [
  "ALTER TABLE tasks ADD COLUMN start_date INTEGER",
  "ALTER TABLE tasks ADD COLUMN priority TEXT NOT NULL DEFAULT 'P2' CHECK(priority IN ('P0', 'P1', 'P2', 'P3'))",
  "ALTER TABLE tasks ADD COLUMN effort INTEGER NOT NULL DEFAULT 1 CHECK(effort > 0)",
  "ALTER TABLE tasks ADD COLUMN project_id INTEGER REFERENCES projects(id) ON DELETE SET NULL",
  "ALTER TABLE tasks ADD COLUMN parent_id INTEGER REFERENCES tasks(id) ON DELETE SET NULL",
  "ALTER TABLE tasks ADD COLUMN recurrence_rule TEXT CHECK(recurrence_rule IS NULL OR recurrence_rule IN ('daily', 'weekly', 'monthly', 'custom'))",
  "ALTER TABLE tasks ADD COLUMN recurrence_interval INTEGER NOT NULL DEFAULT 1 CHECK(recurrence_interval > 0)",
  "ALTER TABLE tasks ADD COLUMN recurrence_active INTEGER NOT NULL DEFAULT 0 CHECK(recurrence_active IN (0, 1))",
  "ALTER TABLE tasks ADD COLUMN series_id TEXT",
];
