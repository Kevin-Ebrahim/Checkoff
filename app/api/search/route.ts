import { NextRequest } from 'next/server';
import { getAppDatabase } from '@/lib/db/db';
import { searchTasks } from '@/lib/db/tasks';

export function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  return Response.json(query ? searchTasks(getAppDatabase(), query) : []);
}
