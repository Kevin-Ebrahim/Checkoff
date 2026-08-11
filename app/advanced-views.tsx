'use client';

import { useMemo, useState, useTransition } from 'react';
import type { Statistics } from '@/lib/db/advanced';
import type { Task } from '@/lib/db/tasks';
import { dateKey, formatDate, parseDateInput } from '@/lib/dates';
import { parseQuickAdd } from '@/lib/quick-add';
import { quickAddAction, rescheduleTaskAction } from './actions';

function addDays(key: string, days: number): string {
  return dateKey(parseDateInput(key)! + days * 86_400_000);
}

export function QuickAdd({ today }: { today: string }) {
  const [input, setInput] = useState('');
  const preview = useMemo(() => parseQuickAdd(input, today ? new Date(`${today}T12:00:00`) : new Date()), [input, today]);
  return <section className="quick-add panel">
    <form action={quickAddAction} onSubmit={() => setInput('')}>
      <label><span>Quick add</span><input name="quickAdd" value={input} onChange={(event) => setInput(event.target.value)}
        placeholder="submit report next friday 5pm #coms3011 !p1 every week" required /></label>
      <button className="primary">Add task</button>
    </form>
    {input && <div className="quick-preview" aria-live="polite">
      <b>{preview.title}</b><span>Due {formatDate(preview.dueDate)}</span>
      <span>{preview.topic ? `Topic: ${preview.topic}` : 'No topic'}</span><span>{preview.priority}</span>
      {preview.recurrenceRule && <span>Repeats {preview.recurrenceRule}</span>}
      {preview.recognised.length > 0 && <small>Parsed: {preview.recognised.join(', ')}</small>}
    </div>}
  </section>;
}

export function CalendarView({ tasks, today }: { tasks: Task[]; today: string }) {
  const [mode, setMode] = useState<'month' | 'week'>('month');
  const [anchor, setAnchor] = useState(today || dateKey(Date.now()));
  const [, startTransition] = useTransition();
  const anchorDate = new Date(`${anchor}T12:00:00Z`);
  const days = useMemo(() => {
    if (mode === 'week') {
      const mondayOffset = (anchorDate.getUTCDay() + 6) % 7;
      const monday = dateKey(anchorDate.getTime() - mondayOffset * 86_400_000);
      return Array.from({ length: 7 }, (_, index) => addDays(monday, index));
    }
    const first = new Date(Date.UTC(anchorDate.getUTCFullYear(), anchorDate.getUTCMonth(), 1, 12));
    const mondayOffset = (first.getUTCDay() + 6) % 7;
    const start = dateKey(first.getTime() - mondayOffset * 86_400_000);
    return Array.from({ length: 42 }, (_, index) => addDays(start, index));
  }, [anchor, mode]);
  const navigate = (direction: number) => {
    const date = new Date(`${anchor}T12:00:00Z`);
    if (mode === 'month') date.setUTCMonth(date.getUTCMonth() + direction);
    else date.setUTCDate(date.getUTCDate() + 7 * direction);
    setAnchor(dateKey(date.getTime()));
  };
  const reschedule = (taskId: number, dueDate: string) => {
    const form = new FormData(); form.set('id', String(taskId)); form.set('dueDate', dueDate);
    startTransition(() => void rescheduleTaskAction(form));
  };
  return <section className="calendar panel">
    <div className="view-controls"><div><button onClick={() => navigate(-1)}>Previous</button><button onClick={() => setAnchor(today)}>Today</button><button onClick={() => navigate(1)}>Next</button></div>
      <strong>{anchorDate.toLocaleDateString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</strong>
      <label>Calendar layout<select value={mode} onChange={(event) => setMode(event.target.value as 'month' | 'week')}><option value="month">Month</option><option value="week">Week</option></select></label></div>
    <div className={`calendar-grid ${mode}`}>
      {days.map((day) => {
        const dayTasks = tasks.filter((task) => dateKey(task.dueDate) === day);
        const date = new Date(`${day}T12:00:00Z`);
        return <div className={`calendar-day ${day === today ? 'today' : ''} ${date.getUTCMonth() !== anchorDate.getUTCMonth() && mode === 'month' ? 'outside' : ''}`}
          key={day} onDragOver={(event) => event.preventDefault()} onDrop={(event) => {
            const id = Number(event.dataTransfer.getData('application/x-focusboard-task'));
            if (id) reschedule(id, day);
          }}>
          <time dateTime={day}>{date.getUTCDate()}</time>
          <div>{dayTasks.slice(0, 4).map((task) => <button draggable key={task.id}
            className={`calendar-task status-${task.status.toLowerCase().replace('-', '')}`}
            onDragStart={(event) => event.dataTransfer.setData('application/x-focusboard-task', String(task.id))}
            title="Drag to another day to reschedule">{task.title}</button>)}</div>
          {dayTasks.length > 4 && <small>+{dayTasks.length - 4} more</small>}
        </div>;
      })}
    </div>
  </section>;
}

export function TimelineView({ tasks, today }: { tasks: Task[]; today: string }) {
  const [days, setDays] = useState(60);
  const start = parseDateInput(today || dateKey(Date.now()))! - 7 * 86_400_000;
  const width = days * 24;
  const position = (epoch: number) => Math.max(0, Math.min(width, (epoch - start) / 86_400_000 * 24));
  return <section className="timeline panel">
    <div className="view-controls"><h2>Timeline</h2><label>Zoom<select value={days} onChange={(event) => setDays(Number(event.target.value))}><option value="30">30 days</option><option value="60">60 days</option><option value="90">90 days</option></select></label></div>
    <div className="timeline-scroll"><div className="timeline-canvas" style={{ width }}>
      <div className="timeline-axis">{Array.from({ length: days }, (_, index) => index % 7 === 0 && <span style={{ left: index * 24 }} key={index}>{formatDate(start + index * 86_400_000)}</span>)}</div>
      <svg className="timeline-links" viewBox={`0 0 ${width} ${Math.max(tasks.length * 48, 1)}`} preserveAspectRatio="none" suppressHydrationWarning>
        {tasks.flatMap((task, row) => task.blocks.map((blockedId) => {
          const targetRow = tasks.findIndex((candidate) => candidate.id === blockedId);
          const target = tasks[targetRow];
          if (!target || targetRow < 0) return null;
          return <path key={`${task.id}-${blockedId}`} d={`M ${position(task.dueDate)} ${row * 48 + 24} C ${position(task.dueDate) + 20} ${row * 48 + 24}, ${position(target.startDate ?? target.createdAt) - 20} ${targetRow * 48 + 24}, ${position(target.startDate ?? target.createdAt)} ${targetRow * 48 + 24}`} />;
        }))}
      </svg>
      <div className="timeline-rows">{tasks.map((task) => {
        const left = position(task.startDate ?? task.createdAt); const right = position(task.dueDate);
        return <div className="timeline-row" key={task.id}><span className="timeline-label">{task.title}</span>
          <div className={`timeline-bar status-${task.status.toLowerCase().replace('-', '')}`} style={{ left, width: Math.max(right - left, 12) }} title={`${formatDate(task.startDate ?? task.createdAt)} to ${formatDate(task.dueDate)}`}>{task.title}</div></div>;
      })}</div>
    </div></div>
  </section>;
}

export function StatisticsView({ statistics }: { statistics: Statistics }) {
  const maximum = Math.max(1, ...statistics.completionByDay.map((row) => row.count));
  return <div className="statistics-grid">
    <section className="stat-card"><span>Current streak</span><b>{statistics.currentStreak} days</b></section>
    <section className="stat-card"><span>Longest streak</span><b>{statistics.longestStreak} days</b></section>
    <section className="panel chart"><h2>Completion over time</h2>{statistics.completionByDay.length ? <div className="bar-chart">{statistics.completionByDay.slice(-30).map((row) => <div key={row.day} title={`${row.day}: ${row.count}`}><i style={{ height: `${100 * row.count / maximum}%` }} /><small>{row.day.slice(5)}</small></div>)}</div> : <p className="muted">Complete a task to begin the chart.</p>}</section>
    <section className="panel"><h2>90-day activity</h2><div className="heatmap">{statistics.activityByDay.map((row) => <span key={row.day} title={`${row.day}: ${row.count} events`} data-level={Math.min(row.count, 4)} />)}</div>{!statistics.activityByDay.length && <p className="muted">No activity yet.</p>}</section>
    <section className="panel"><h2>Completed by topic</h2>{statistics.topicBreakdown.length ? statistics.topicBreakdown.map((row) => <div className="topic-stat" key={row.topic}><span>{row.topic}</span><b>{row.count}</b></div>) : <p className="muted">No completed topics yet.</p>}</section>
  </div>;
}
