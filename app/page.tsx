import { getAppDatabase } from '@/lib/db/db';
import { countTasks, getActivity, getSetting, listProjects, listTags, listTasks, listViews } from '@/lib/db/tasks';
import { getStatistics } from '@/lib/db/advanced';
import Workspace from './workspace';

export const dynamic = 'force-dynamic';
const PAGE_SIZE = 100;

export default async function Home({ searchParams }: { searchParams: Promise<{ page?: string }> }) {
  const parameters = await searchParams;
  const page = Math.max(Number(parameters.page ?? 1) || 1, 1);
  const db = getAppDatabase();
  return <Workspace
    tasks={listTasks(db, { limit: PAGE_SIZE, offset: (page - 1) * PAGE_SIZE })}
    archived={listTasks(db, { archived: true, limit: PAGE_SIZE })}
    totalTasks={countTasks(db)} page={page} pageSize={PAGE_SIZE}
    tags={listTags(db)} projects={listProjects(db)} views={listViews(db)}
    activity={getActivity(db, undefined, 500)} statistics={getStatistics(db)}
    settings={{ theme: getSetting(db, 'theme') ?? 'system', density: getSetting(db, 'density') ?? 'comfortable' }}
  />;
}
