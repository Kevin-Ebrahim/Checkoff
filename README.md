# Focusboard — COMS3011A Lab 2

A local, SQLite-backed productivity workspace. There is one local user and no authentication. Tasks are archived in place and are never deleted.

## Run

```bash
npm install
npm run dev                 # http://localhost:3000
npm test                    # isolated in-memory database tests
npm run typecheck
npm run build
```

The default database is `./tasks.sqlite`; set `DATABASE_URL` to use another SQLite file. Data survives restarts.

## CLI, seed, and export

The CLI uses the same database/domain layer as the web app:

```bash
npm run todo -- add "Read the lab brief"
npm run todo -- list
npm run todo -- done 12
npm run todo -- archive 12
npm run seed                 # refuses to overwrite a non-empty database
npm run seed -- --force      # explicitly add a demonstration dataset
DATABASE_URL=./scale.sqlite npm run seed -- --count 10000
```

Download the active task calendar at `/api/export` (for example `http://localhost:3000/api/export`) and open the resulting `focusboard.ics` in a calendar application. Export is read-only.

## Using the workspace

- Search uses ranked SQLite FTS5 matching over task titles and descriptions.
- Selecting multiple tag filters uses intersection semantics: a task must have every selected tag.
- Saved views preserve the current view, filters, project, sort key, and order in SQLite.
- The Kanban board groups active tasks into Todo, In-Progress, and Complete. Drag cards between columns or use the keyboard-accessible move buttons.
- Calendar month/week views support drag-to-reschedule; Timeline shows start/due bars and dependency arrows.
- Quick add parses relative dates, topics, priorities and recurrence. Filter queries support negation and `OR`.
- Subtasks support recursive progress, dependencies reject cycles, and recurrence preserves past instances.
- `Ctrl/Cmd Z` and `Ctrl/Cmd Shift Z` undo and redo persisted operations from the activity log.
- Today shows overdue tasks, tasks due today, then other In-Progress work without duplicates. Future-start tasks wait until their start date.
- Activity is append-only; each task also has a readable History dialog.
- Manage tag names and colours under Settings. Appearance and density choices also persist in SQLite.

Keyboard shortcuts:

- `Ctrl/Cmd K`: open the fuzzy command palette.
- `N`: create a task when focus is not inside a form field.
- `?`: open the shortcut reference.
- `Escape`: close the active dialog.
- `Ctrl/Cmd Z`: undo; `Ctrl/Cmd Shift Z`: redo.

## Implemented Lab 2 codes

DS1 Subtasks, DS2 Tags, DS3 Projects, DS4 Dependencies, DS5 Recurrence, DS6 Priority and effort, IS1 Natural-language quick add, IS2 Filter query language, IS3 SQLite FTS5 search, IS4 Command palette, IS5 Keyboard operation, VW1 Kanban, VW2 Calendar, VW3 Today, VW4 Timeline, VW5 Saved views, VW6 Scale pagination, TH1 Activity, TH2 Undo/redo, TH3 History, TH4 Statistics, TH5 Start dates/snooze, IP2 iCalendar, IP5 CLI, QC1 20 real tests, QC3 Seed, and QC5 Appearance.

Not claimed: IP1 general import/export, IP3 backup/restore (versioned non-destructive migrations are present), IP4 full CRUD/OpenAPI (task deletion is forbidden by Core), IP6 MCP, QC2 Playwright E2E, and QC4 automated axe. The UI still includes labels, roles, focus styles and keyboard paths, but no automated axe result is claimed.
