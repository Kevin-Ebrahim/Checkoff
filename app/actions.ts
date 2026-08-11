'use server';

import { revalidatePath } from 'next/cache';
import { getAppDatabase } from '@/lib/db/db';
import { createTask } from '@/lib/db/tasks';

export async function createTaskAction(formData: FormData): Promise<void> {
  const title = String(formData.get('title') ?? '').trim();
  const description = String(formData.get('description') ?? '').trim();
  const dueDateInput = String(formData.get('dueDate') ?? '');
  const topic = String(formData.get('topic') ?? '').trim();

  if (!title || !dueDateInput) {
    throw new Error('Title and due date are required');
  }

  const dueDate = new Date(dueDateInput).getTime();

  createTask(getAppDatabase(), {
    title,
    description,
    dueDate,
    topic,
  });

  revalidatePath('/');
}
