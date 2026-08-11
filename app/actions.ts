'use server';
import { revalidatePath } from 'next/cache';
import { getAppDatabase } from '@/lib/db/db';
import { archiveTask, createProject, createTag, createTask, deleteTag, deleteView, saveView, setSetting, snoozeTask, updateTag, updateTask } from '@/lib/db/tasks';
import { parseDateInput } from '@/lib/dates';

const num=(v:FormDataEntryValue|null)=>v===null||v===''?undefined:Number(v);
const date=(v:FormDataEntryValue|null)=>parseDateInput(String(v??''));
function common(form:FormData){const title=String(form.get('title')??'').trim();if(!title)throw new Error('Title is required');const dueDate=date(form.get('dueDate'));if(!dueDate)throw new Error('Due date is required');return {title,description:String(form.get('description')??'').trim(),dueDate,startDate:date(form.get('startDate')),topic:String(form.get('topic')??'').trim(),status:(String(form.get('status')??'Todo')) as 'Todo'|'In-Progress'|'Complete',priority:(String(form.get('priority')??'P2')) as 'P0'|'P1'|'P2'|'P3',effort:num(form.get('effort'))??1,projectId:num(form.get('projectId'))??null,tagIds:form.getAll('tagIds').map(Number)};}
export async function createTaskAction(form:FormData){createTask(getAppDatabase(),common(form));revalidatePath('/');}
export async function updateTaskAction(form:FormData){const id=Number(form.get('id'));updateTask(getAppDatabase(),id,common(form));revalidatePath('/');}
export async function statusTaskAction(form:FormData){updateTask(getAppDatabase(),Number(form.get('id')),{status:String(form.get('status')) as 'Todo'|'In-Progress'|'Complete'});revalidatePath('/');}
export async function archiveTaskAction(form:FormData){archiveTask(getAppDatabase(),Number(form.get('id')));revalidatePath('/');}
export async function snoozeTaskAction(form:FormData){snoozeTask(getAppDatabase(),Number(form.get('id')),Number(form.get('days')??1),String(form.get('today')??''));revalidatePath('/');}
export async function tagAction(form:FormData){const db=getAppDatabase();const op=String(form.get('op'));if(op==='create')createTag(db,String(form.get('name')),String(form.get('color')??'#6d7cff'));if(op==='rename')updateTag(db,Number(form.get('id')),String(form.get('name')),String(form.get('color')??'#6d7cff'));if(op==='delete')deleteTag(db,Number(form.get('id')));revalidatePath('/');}
export async function projectAction(form:FormData){createProject(getAppDatabase(),String(form.get('name')),String(form.get('description')??''));revalidatePath('/');}
export async function savedViewAction(form:FormData){const db=getAppDatabase();if(String(form.get('op'))==='save')saveView(db,String(form.get('name')),JSON.parse(String(form.get('configuration'))));if(String(form.get('op'))==='delete')deleteView(db,Number(form.get('id')));revalidatePath('/');}
export async function settingsAction(form:FormData){setSetting(getAppDatabase(),String(form.get('key')),String(form.get('value')));revalidatePath('/');}
