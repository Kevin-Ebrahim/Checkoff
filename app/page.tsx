import { getAppDatabase } from '@/lib/db/db';
import { listTasks } from '@/lib/db/tasks';
import { createTaskAction } from './actions';

export const dynamic = 'force-dynamic';

export default function Home() {
  const tasks = listTasks(getAppDatabase());

  return (
    <main>
      <h1>Task App</h1>

      <form action={createTaskAction}>
        <div>
          <label htmlFor="title">Title</label>
          <input id="title" name="title" type="text" required />
        </div>
        <div>
          <label htmlFor="description">Description</label>
          <textarea id="description" name="description" />
        </div>
        <div>
          <label htmlFor="dueDate">Due Date</label>
          <input id="dueDate" name="dueDate" type="date" required />
        </div>
        <div>
          <label htmlFor="topic">Topic</label>
          <input id="topic" name="topic" type="text" />
        </div>
        <button type="submit">Add Task</button>
      </form>

      <h2>Active Tasks</h2>
      <ul>
        {tasks.map((task) => (
          <li key={task.id}>
            <strong>{task.title}</strong> — {task.description} — Due{' '}
            {new Date(task.dueDate).toLocaleDateString()} — {task.topic} —{' '}
            {task.status}
          </li>
        ))}
      </ul>
    </main>
  );
}
