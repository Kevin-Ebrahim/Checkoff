'use server';
import { revalidatePath } from 'next/cache';
import { getAppDatabase } from '@/lib/db/db';
import { archiveTask, createProject, createTag, createTask, deleteTag, deleteView, endRecurrenceSeries, saveView, setSetting, snoozeTask, updateTag, updateTask } from '@/lib/db/tasks';
import { parseDateInput } from '@/lib/dates';
import { parseQuickAdd } from '@/lib/quick-add';
import { redoLast, undoLast } from '@/lib/db/advanced';

const num=(v:FormDataEntryValue|null)=>v===null||v===''?undefined:Number(v);
const date=(v:FormDataEntryValue|null)=>parseDateInput(String(v??''));
function common(form:FormData){const title=String(form.get('title')??'').trim();if(!title)throw new Error('Title is required');const dueDate=date(form.get('dueDate'));if(!dueDate)throw new Error('Due date is required');const recurrence=String(form.get('recurrenceRule')??'');return {title,description:String(form.get('description')??'').trim(),dueDate,startDate:date(form.get('startDate')),topic:String(form.get('topic')??'').trim(),status:(String(form.get('status')??'Todo')) as 'Todo'|'In-Progress'|'Complete',priority:(String(form.get('priority')??'P2')) as 'P0'|'P1'|'P2'|'P3',effort:num(form.get('effort'))??1,projectId:num(form.get('projectId'))??null,parentId:num(form.get('parentId'))??null,tagIds:form.getAll('tagIds').map(Number),blockerIds:form.getAll('blockerIds').map(Number),recurrenceRule:recurrence?recurrence as 'daily'|'weekly'|'monthly'|'custom':null,recurrenceInterval:num(form.get('recurrenceInterval'))??1,recurrenceActive:Boolean(recurrence)};}
export async function createTaskAction(form:FormData){createTask(getAppDatabase(),common(form));revalidatePath('/');}
export async function updateTaskAction(form:FormData){const id=Number(form.get('id'));updateTask(getAppDatabase(),id,common(form));revalidatePath('/');}
export async function statusTaskAction(form:FormData):Promise<{ok:true}|{ok:false;error:string}>{
  try{
    updateTask(getAppDatabase(),Number(form.get('id')),{status:String(form.get('status')) as 'Todo'|'In-Progress'|'Complete'});
    revalidatePath('/');
    return {ok:true};
  }catch(error){
    return {ok:false,error:error instanceof Error?error.message:'Could not change task status'};
  }
}
export async function archiveTaskAction(form:FormData){archiveTask(getAppDatabase(),Number(form.get('id')));revalidatePath('/');}
export async function snoozeTaskAction(form:FormData){snoozeTask(getAppDatabase(),Number(form.get('id')),Number(form.get('days')??1),String(form.get('today')??''));revalidatePath('/');}
export async function tagAction(form:FormData){const db=getAppDatabase();const op=String(form.get('op'));if(op==='create')createTag(db,String(form.get('name')),String(form.get('color')??'#6d7cff'));if(op==='rename')updateTag(db,Number(form.get('id')),String(form.get('name')),String(form.get('color')??'#6d7cff'));if(op==='delete')deleteTag(db,Number(form.get('id')));revalidatePath('/');}
export async function projectAction(form:FormData){createProject(getAppDatabase(),String(form.get('name')),String(form.get('description')??''));revalidatePath('/');}
export async function savedViewAction(form:FormData){const db=getAppDatabase();if(String(form.get('op'))==='save')saveView(db,String(form.get('name')),JSON.parse(String(form.get('configuration'))));if(String(form.get('op'))==='delete')deleteView(db,Number(form.get('id')));revalidatePath('/');}
export async function settingsAction(form:FormData){setSetting(getAppDatabase(),String(form.get('key')),String(form.get('value')));revalidatePath('/');}
export async function quickAddAction(form:FormData){const parsed=parseQuickAdd(String(form.get('quickAdd')??''));createTask(getAppDatabase(),parsed);revalidatePath('/');}
export async function undoAction(){undoLast(getAppDatabase());revalidatePath('/');}
export async function redoAction(){redoLast(getAppDatabase());revalidatePath('/');}
export async function endSeriesAction(form:FormData){endRecurrenceSeries(getAppDatabase(),String(form.get('seriesId')));revalidatePath('/');}
export async function rescheduleTaskAction(form:FormData){const dueDate=date(form.get('dueDate'));if(!dueDate)throw new Error('Due date required');updateTask(getAppDatabase(),Number(form.get('id')),{dueDate});revalidatePath('/');}
