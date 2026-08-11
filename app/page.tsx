import { getAppDatabase } from '@/lib/db/db';
import { getActivity, getSetting, listProjects, listTags, listTasks, listViews } from '@/lib/db/tasks';
import Workspace from './workspace';
export const dynamic='force-dynamic';
export default function Home(){const db=getAppDatabase();return <Workspace tasks={listTasks(db)} archived={listTasks(db,{archived:true})} tags={listTags(db)} projects={listProjects(db)} views={listViews(db)} activity={getActivity(db)} settings={{theme:getSetting(db,'theme')??'system',density:getSetting(db,'density')??'comfortable'}}/>}
