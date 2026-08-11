import type { Task } from './db/tasks';
import { dateKey, isOverdue } from './dates';

export interface FilterQueryResult {
  error?: string;
  matches: (task: Task, today: string) => boolean;
}

type Predicate = (task: Task, today: string) => boolean;

function tokenPredicate(raw: string): Predicate | string {
  const negated = raw.startsWith('-');
  const token = negated ? raw.slice(1) : raw;
  let predicate: Predicate;
  if (token === 'is:overdue') predicate = (task, today) => isOverdue(task, today);
  else if (token === 'is:complete') predicate = (task) => task.status === 'Complete';
  else if (token.startsWith('topic:')) {
    const value = token.slice(6).toLowerCase();
    if (!value) return `Missing topic in token “${raw}”`;
    predicate = (task) => task.topic.toLowerCase() === value;
  } else if (token.startsWith('tag:')) {
    const value = token.slice(4).toLowerCase();
    if (!value) return `Missing tag in token “${raw}”`;
    predicate = (task) => task.tags.some((tag) => tag.name.toLowerCase() === value);
  } else if (/^due:[<>]\d{4}-\d{2}-\d{2}$/.test(token)) {
    const operator = token[4]; const value = token.slice(5);
    predicate = (task) => operator === '<' ? dateKey(task.dueDate) < value : dateKey(task.dueDate) > value;
  } else if (/^priority:p[0-3]$/i.test(token)) {
    const value = token.slice(9).toUpperCase();
    predicate = (task) => task.priority === value;
  } else if (token.startsWith('status:')) {
    const value = token.slice(7).toLowerCase();
    const allowed = ['todo', 'in-progress', 'complete'];
    if (!allowed.includes(value)) return `Invalid status in token “${raw}”`;
    predicate = (task) => task.status.toLowerCase() === value;
  } else if (token.includes(':')) return `Unknown filter token “${raw}”`;
  else predicate = (task) => `${task.title} ${task.description}`.toLowerCase().includes(token.toLowerCase());
  return negated ? (task, today) => !predicate(task, today) : predicate;
}

export function parseFilterQuery(query: string): FilterQueryResult {
  const tokens = query.trim().split(/\s+/).filter(Boolean);
  if (!tokens.length) return { matches: () => true };
  const groups: Predicate[][] = [[]];
  let negateNext = false;
  for (const raw of tokens) {
    if (raw.toUpperCase() === 'OR') {
      if (!groups.at(-1)?.length) return { error: 'OR must appear between two filters', matches: () => false };
      groups.push([]); continue;
    }
    if (raw.toUpperCase() === 'NOT') { negateNext = true; continue; }
    const parsed = tokenPredicate(negateNext ? `-${raw}` : raw);
    negateNext = false;
    if (typeof parsed === 'string') return { error: parsed, matches: () => false };
    groups.at(-1)!.push(parsed);
  }
  if (negateNext) return { error: 'NOT must be followed by a filter', matches: () => false };
  if (!groups.at(-1)?.length) return { error: 'OR must be followed by a filter', matches: () => false };
  return { matches: (task, today) => groups.some((group) => group.every((predicate) => predicate(task, today))) };
}
