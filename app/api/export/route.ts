import { getAppDatabase } from '@/lib/db/db';
import { listTasks } from '@/lib/db/tasks';

function esc(value:string){return value.replace(/[\\;,\n]/g,(c)=>c==='\\'?'\\\\':c===';'?'\\;':c===','?'\\,':'\\n')}
function stamp(ms:number){return new Date(ms).toISOString().replace(/[-:]/g,'').replace(/\.\d{3}Z$/,'Z')}
export function GET(){const tasks=listTasks(getAppDatabase(),{archived:false});const lines=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//COMS3011A Lab 2//Task planner//EN','CALSCALE:GREGORIAN'];for(const t of tasks){const status=t.status==='Complete'?'COMPLETED':t.status==='In-Progress'?'IN-PROCESS':'NEEDS-ACTION';lines.push('BEGIN:VTODO',`UID:task-${t.id}@coms3011a`,`DTSTAMP:${stamp(t.createdAt)}`,`DTSTART:${stamp(t.startDate??t.createdAt)}`,`DUE:${stamp(t.dueDate)}`,`SUMMARY:${esc(t.title)}`,`DESCRIPTION:${esc(t.description)}`,`CATEGORIES:${esc(t.topic)}`,`PRIORITY:${Number(t.priority.slice(1))+1}`,`STATUS:${status}`,'END:VTODO')}lines.push('END:VCALENDAR');return new Response(lines.join('\r\n')+'\r\n',{headers:{'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'attachment; filename="focusboard.ics"'}})}
