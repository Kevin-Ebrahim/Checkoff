import { existsSync } from 'node:fs';
import { getAppDatabase } from './lib/db/db';
import { createProject, createTag, createTask, listProjects, listTags } from './lib/db/tasks';

const databasePath = process.env.DATABASE_URL ?? './tasks.sqlite';
const db = getAppDatabase();
const force = process.argv.includes('--force');
const existing = (db.prepare('SELECT COUNT(*) count FROM tasks').get() as { count: number }).count;

if (existsSync(databasePath) && existing > 0 && !force) {
  console.error('Database already contains tasks. Use another DATABASE_URL or pass --force intentionally.');
  process.exitCode = 1;
} else {
  const currentProjects = listProjects(db);
  const currentTags = listTags(db);
  const projectNames = ['Research', 'Build', 'Personal', 'Operations'];
  const projects = currentProjects.length
    ? currentProjects
    : projectNames.map((name) => createProject(db, name, `${name} planning and delivery`));
  const tags = currentTags.length
    ? currentTags
    : [
      ['reading', '#5967e8'], ['deep-work', '#e28b52'],
      ['meeting', '#43a889'], ['lab', '#a46de2'],
    ].map(([name, color]) => createTag(db, name, color));
  const titles = [
    'Review distributed systems notes', 'Draft experiment methodology',
    'Prepare weekly planning brief', 'Refactor task ingestion pipeline',
    'Summarise reading on concurrency', 'Book focus session with team',
    'Check integration test fixtures', 'Write discussion points for lab',
  ];
  const qualifiers = ['initial pass', 'peer review', 'final polish', 'follow-up'];
  const topics = ['Research', 'Engineering', 'Planning', 'Admin', 'COMS3011A'];

  db.exec('BEGIN');
  try {
    for (let index = 0; index < 320; index += 1) {
      const dueDate = Date.now() + ((index % 45) - 10) * 86_400_000;
      createTask(db, {
        title: `${titles[index % titles.length]} — ${qualifiers[index % qualifiers.length]}`,
        description: `A realistic ${topics[index % topics.length].toLowerCase()} task with enough context for list, search, and history demonstrations.`,
        topic: topics[index % topics.length],
        dueDate,
        startDate: index % 9 === 0 ? Date.now() + 2 * 86_400_000 : null,
        status: index % 11 === 0 ? 'Complete' : index % 3 === 0 ? 'In-Progress' : 'Todo',
        priority: (['P0', 'P1', 'P2', 'P3'] as const)[index % 4],
        effort: [1, 2, 3, 5, 8][index % 5],
        projectId: projects[index % projects.length].id,
        tagIds: [tags[index % tags.length].id, ...(index % 5 === 0 ? [tags[(index + 1) % tags.length].id] : [])],
      });
    }
    db.exec('COMMIT');
    console.log('Seeded 320 tasks.');
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
