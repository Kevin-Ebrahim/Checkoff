import { existsSync } from 'node:fs';
import { getAppDatabase } from './lib/db/db';
import { createProject, createTag, createTask, listProjects, listTags } from './lib/db/tasks';

const databasePath = process.env.DATABASE_URL ?? './tasks.sqlite';
const db = getAppDatabase();
const force = process.argv.includes('--force');
const countFlag = process.argv.indexOf('--count');
const requestedCount = countFlag >= 0 ? Number(process.argv[countFlag + 1]) : 320;
const count = Number.isInteger(requestedCount) && requestedCount > 0 ? requestedCount : 320;
const existing = (db.prepare('SELECT COUNT(*) count FROM tasks').get() as { count: number }).count;

if (existsSync(databasePath) && existing > 0 && !force) {
  console.error('Database already contains tasks. Use another DATABASE_URL or pass --force intentionally.');
  process.exitCode = 1;
} else {
  const currentProjects = listProjects(db);
  const currentTags = listTags(db);
  const projectNames = ['Research', 'Build', 'Personal', 'Operations'];
  const projects = projectNames.map((name) => (
    currentProjects.find((project) => project.name.toLowerCase() === name.toLowerCase())
    ?? createProject(db, name, `${name} planning and delivery`)
  ));
  const tagDefinitions = [
    ['reading', '#5967e8'], ['deep-work', '#e28b52'],
    ['meeting', '#43a889'], ['lab', '#a46de2'],
  ] as const;
  const tags = tagDefinitions.map(([name, color]) => (
    currentTags.find((tag) => tag.name.toLowerCase() === name.toLowerCase())
    ?? createTag(db, name, color)
  ));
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
    const created: { id: number }[] = [];
    for (let index = 0; index < count; index += 1) {
      const dueDate = Date.now() + ((index % 45) - 10) * 86_400_000;
      const parentId = index % 50 === 1 ? created[index - 1]?.id : index % 50 === 2 ? created[index - 1]?.id : null;
      const blockerIds = index > 0 && index % 20 === 0 ? [created[index - 1].id] : [];
      const task = createTask(db, {
        title: `${titles[index % titles.length]} — ${qualifiers[index % qualifiers.length]}`,
        description: `A realistic ${topics[index % topics.length].toLowerCase()} task with enough context for list, search, and history demonstrations.`,
        topic: topics[index % topics.length],
        dueDate,
        startDate: index % 9 === 0 ? Date.now() + 2 * 86_400_000 : null,
        status: blockerIds.length ? 'Todo' : index % 11 === 0 ? 'Complete' : index % 3 === 0 ? 'In-Progress' : 'Todo',
        priority: (['P0', 'P1', 'P2', 'P3'] as const)[index % 4],
        effort: [1, 2, 3, 5, 8][index % 5],
        projectId: projects[index % projects.length].id,
        tagIds: [tags[index % tags.length].id, ...(index % 5 === 0 ? [tags[(index + 1) % tags.length].id] : [])],
        parentId,
        blockerIds,
        recurrenceRule: index % 31 === 0 ? 'monthly' : null,
        recurrenceActive: index % 31 === 0,
      });
      created.push(task);
    }
    db.exec('COMMIT');
    console.log(`Seeded ${count} tasks.`);
  } catch (error) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw error;
  }
}
