import { schedule, type ScheduledTask } from 'node-cron';
import { eq } from 'drizzle-orm';
import { getDb } from '../db/connection.js';
import { users } from '../db/schema.js';
import { getTimezone } from '../config/timezone.js';
import { NetWorthService } from '../services/networth.service.js';
import { registerJob, recordJobRun } from './status.js';

let task: ScheduledTask | null = null;
let running = false;
export async function recordDailyNetWorth(): Promise<void> {
  if (running) return;
  running = true;
  const start = Date.now();
  try {
    for (const user of getDb().select({ id: users.id }).from(users).where(eq(users.disabled, false)).all()) {
      await NetWorthService.createSnapshot(user.id);
    }
    recordJobRun('networth', 'success', Date.now() - start, 'Daily observations recorded');
  } catch (error) {
    recordJobRun('networth', 'error', Date.now() - start, error instanceof Error ? error.message : String(error));
  } finally { running = false; }
}
export function startNetWorthJob(): void {
  registerJob('networth');
  // First daily observation is kept; hourly retries cover users created after startup.
  task = schedule('15 * * * *', () => { void recordDailyNetWorth(); }, { timezone: getTimezone() });
  void recordDailyNetWorth();
}
export function stopNetWorthJob(): void { task?.stop(); task = null; }
