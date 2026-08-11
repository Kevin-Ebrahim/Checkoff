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
```

Download the active task calendar at `/api/export` (for example `http://localhost:3000/api/export`) and open the resulting `focusboard.ics` in a calendar application. Export is read-only.

## Implemented Lab 2 codes

DS2 Tags, DS3 Projects, DS6 Priority and effort, IS3 SQLite FTS5 search, IS4 command palette, IS5 keyboard operation, VW3 Today, VW5 saved-view persistence, TH1 append-only activity, TH3 task-history data, TH5 start dates and snooze domain operation, IP2 iCalendar export, IP5 shared-logic CLI, QC3 safe realistic seed script, QC5 SQLite-backed appearance settings. The optional scale work is supported by indexed relation queries but the UI remains a compact full-list view.

Today deliberately orders overdue work first, then tasks due today, then remaining In-Progress work. Future-start tasks remain in the normal list and search but are excluded from Today until their start date.

