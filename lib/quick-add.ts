import type { Priority, RecurrenceRule } from './db/tasks';
import { localTodayKey, parseDateInput } from './dates';

export interface QuickAddResult {
  title: string;
  dueDate: number;
  topic: string;
  priority: Priority;
  recurrenceRule: RecurrenceRule | null;
  recurrenceInterval: number;
  recognised: string[];
}

function nextWeekday(now: Date, weekday: number): Date {
  const result = new Date(now);
  const delta = ((weekday - now.getDay() + 7) % 7) || 7;
  result.setDate(now.getDate() + delta);
  return result;
}

export function parseQuickAdd(input: string, now = new Date()): QuickAddResult {
  let remaining = input.trim();
  const recognised: string[] = [];
  let topic = '';
  let priority: Priority = 'P2';
  let recurrenceRule: RecurrenceRule | null = null;
  let recurrenceInterval = 1;
  let due = new Date(parseDateInput(localTodayKey(now))!);

  remaining = remaining.replace(/(?:^|\s)#([\w-]+)/g, (match, value: string) => {
    topic = value; recognised.push(match.trim()); return ' ';
  });
  remaining = remaining.replace(/(?:^|\s)!p([0-3])\b/gi, (match, value: string) => {
    priority = `P${value}` as Priority; recognised.push(match.trim()); return ' ';
  });
  remaining = remaining.replace(/\bevery\s+(?:(\d+)\s+)?(day|days|daily|week|weeks|weekly|month|months|monthly)\b/i,
    (match, count: string | undefined, unit: string) => {
      recurrenceInterval = Number(count ?? 1);
      recurrenceRule = unit.startsWith('month') ? 'monthly' : unit.startsWith('week') ? 'weekly'
        : recurrenceInterval === 1 ? 'daily' : 'custom';
      recognised.push(match); return ' ';
    });

  const weekdays: Record<string, number> = {
    sunday: 0, monday: 1, tuesday: 2, wednesday: 3,
    thursday: 4, friday: 5, saturday: 6,
  };
  let dateMatched = false;
  remaining = remaining.replace(/\bnext\s+(sunday|monday|tuesday|wednesday|thursday|friday|saturday)\b/i,
    (match, day: string) => {
      due = nextWeekday(now, weekdays[day.toLowerCase()]); dateMatched = true;
      recognised.push(match); return ' ';
    });
  remaining = remaining.replace(/\btomorrow\b/i, (match) => {
    due = new Date(now); due.setDate(now.getDate() + 1); dateMatched = true;
    recognised.push(match); return ' ';
  });
  remaining = remaining.replace(/\bin\s+(\d+)\s+days?\b/i, (match, count: string) => {
    due = new Date(now); due.setDate(now.getDate() + Number(count)); dateMatched = true;
    recognised.push(match); return ' ';
  });
  remaining = remaining.replace(/\b(\d{4}-\d{2}-\d{2})\b/, (match, key: string) => {
    due = new Date(parseDateInput(key)!); dateMatched = true; recognised.push(match); return ' ';
  });
  remaining = remaining.replace(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i,
    (match, hourText: string, minuteText: string | undefined, meridiem: string) => {
      let hour = Number(hourText) % 12;
      if (meridiem.toLowerCase() === 'pm') hour += 12;
      due.setUTCHours(hour, Number(minuteText ?? 0), 0, 0);
      recognised.push(match); return ' ';
    });
  if (dateMatched) {
    due = new Date(Date.UTC(due.getFullYear(), due.getMonth(), due.getDate(), due.getUTCHours() || 12, due.getUTCMinutes()));
  }
  const title = remaining.replace(/\s+/g, ' ').trim() || input.trim();
  return { title, dueDate: due.getTime(), topic, priority, recurrenceRule, recurrenceInterval, recognised };
}
