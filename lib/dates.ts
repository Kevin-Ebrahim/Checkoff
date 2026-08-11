import type { Task } from './db/tasks';

const DAY_MS = 86_400_000;

export function parseDateInput(value: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const [year, month, day] = value.split('-').map(Number);
  return Date.UTC(year, month - 1, day, 12);
}

export function dateKey(epoch: number): string {
  return new Date(epoch).toISOString().slice(0, 10);
}

export function localTodayKey(now = new Date()): string {
  const year = now.getFullYear();
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const day = String(now.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDate(epoch: number): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(epoch);
}

export function isOverdue(task: Task, today: string): boolean {
  return task.status !== 'Complete' && dateKey(task.dueDate) < today;
}

export function listTodayTasks(tasks: Task[], today: string): Task[] {
  const rank = (task: Task): number => {
    const due = dateKey(task.dueDate);
    if (due < today) return 0;
    if (due === today) return 1;
    return 2;
  };

  return tasks
    .filter((task) => {
      if (task.status === 'Complete') return false;
      if (task.startDate && dateKey(task.startDate) > today) return false;
      const due = dateKey(task.dueDate);
      return due <= today || task.status === 'In-Progress';
    })
    .sort((left, right) =>
      rank(left) - rank(right) || left.dueDate - right.dueDate || left.id - right.id,
    );
}

export function snoozedDate(startDate: number | null, today: string, days: number): number {
  const base = startDate && dateKey(startDate) > today
    ? startDate
    : parseDateInput(today)!;
  return base + days * DAY_MS;
}
