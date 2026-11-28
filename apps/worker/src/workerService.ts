export interface QueuedJob<T = unknown> {
  id: string;
  queue: 'campaign-dispatch' | 'contact-import' | 'webhook-events';
  payload: T;
  createdAt: string;
  status: 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
}

const localQueue: QueuedJob[] = [];

export function enqueueWorkerJob<T>(
  queue: QueuedJob['queue'],
  payload: T
): QueuedJob<T> {
  const job: QueuedJob<T> = {
    id: `job_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
    queue,
    payload,
    createdAt: new Date().toISOString(),
    status: 'QUEUED',
  };
  localQueue.unshift(job);
  if (localQueue.length > 200) localQueue.pop();
  return job;
}

export function getWorkerQueueStats() {
  return {
    mode: process.env.REDIS_URL ? 'REDIS_BULLMQ' : 'IN_PROCESS_ADAPTER',
    redisConfigured: Boolean(process.env.REDIS_URL),
    recentJobsCount: localQueue.length,
  };
}
