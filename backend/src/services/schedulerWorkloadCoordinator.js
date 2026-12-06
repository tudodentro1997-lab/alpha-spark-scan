import logger from '../utils/logger.js';
import { androsMetrics } from './observability/metrics.js';

const DEFAULT_MAX_QUEUE = 12;

export class SchedulerWorkloadCoordinator {
  constructor({ maxQueue = DEFAULT_MAX_QUEUE } = {}) {
    this.maxQueue = maxQueue;
    this.active = null;
    this.queue = [];
    this.sequence = 0;
    this.stats = {
      started: 0,
      completed: 0,
      failed: 0,
      deduplicated: 0,
      dropped: 0,
      maxObservedQueue: 0,
      totalQueueWaitMs: 0,
      totalRuntimeMs: 0
    };
  }

  has(key) {
    return this.active?.key === key || this.queue.some(item => item.key === key);
  }

  enqueue({ key, priority = 0, task }) {
    if (!key || typeof task !== 'function') {
      return Promise.reject(new Error('Workload key e task sao obrigatorios.'));
    }

    if (this.has(key)) {
      this.stats.deduplicated++;
      androsMetrics.recordQueueJob({ queue: workloadQueueName(key), result: 'skipped' });
      return Promise.resolve({ skipped: true, reason: 'WORKLOAD_ALREADY_RUNNING_OR_QUEUED', key });
    }

    if (this.queue.length >= this.maxQueue) {
      this.stats.dropped++;
      androsMetrics.recordQueueJob({ queue: workloadQueueName(key), result: 'blocked' });
      return Promise.resolve({ skipped: true, reason: 'WORKLOAD_QUEUE_FULL', key });
    }

    return new Promise((resolve, reject) => {
      this.queue.push({
        key,
        priority: Number(priority) || 0,
        sequence: this.sequence++,
        task,
        resolve,
        reject,
        queuedAt: Date.now()
      });
      this.queue.sort((a, b) => b.priority - a.priority || a.sequence - b.sequence);
      this.stats.maxObservedQueue = Math.max(this.stats.maxObservedQueue, this.queue.length);
      void this.drain();
    });
  }

  async drain() {
    if (this.active || this.queue.length === 0) return;
    const item = this.queue.shift();
    item.startedAt = Date.now();
    this.active = item;
    this.stats.started++;
    this.stats.totalQueueWaitMs += item.startedAt - item.queuedAt;
    androsMetrics.recordQueueWait({ queue: workloadQueueName(item.key), waitMs: item.startedAt - item.queuedAt });

    try {
      const result = await item.task();
      this.stats.completed++;
      androsMetrics.recordQueueJob({ queue: workloadQueueName(item.key), result: 'success' });
      item.resolve(result);
    } catch (error) {
      this.stats.failed++;
      androsMetrics.recordQueueJob({ queue: workloadQueueName(item.key), result: 'error' });
      item.reject(error);
    } finally {
      const finishedAt = Date.now();
      const runtimeMs = finishedAt - item.startedAt;
      const durationMs = Date.now() - item.queuedAt;
      this.stats.totalRuntimeMs += runtimeMs;
      if (durationMs > 5 * 60 * 1000) {
        logger.warn(`[SCHEDULER-WORKLOAD] ${item.key} levou ${Math.round(durationMs / 1000)}s entre fila e conclusao (fila=${Math.round((item.startedAt - item.queuedAt) / 1000)}s, execucao=${Math.round(runtimeMs / 1000)}s).`);
      }
      this.active = null;
      void this.drain();
    }
  }

  getStatus() {
    return {
      active: this.active ? {
        key: this.active.key,
        priority: this.active.priority,
        startedOrQueuedAt: new Date(this.active.queuedAt).toISOString(),
        queuedAt: new Date(this.active.queuedAt).toISOString(),
        startedAt: new Date(this.active.startedAt).toISOString(),
        queueWaitMs: this.active.startedAt - this.active.queuedAt
      } : null,
      queued: this.queue.map(item => ({
        key: item.key,
        priority: item.priority,
        queuedAt: new Date(item.queuedAt).toISOString()
      })),
      stats: {
        ...this.stats,
        averageQueueWaitMs: this.stats.started > 0
          ? Math.round(this.stats.totalQueueWaitMs / this.stats.started)
          : 0,
        averageRuntimeMs: this.stats.completed + this.stats.failed > 0
          ? Math.round(this.stats.totalRuntimeMs / (this.stats.completed + this.stats.failed))
          : 0
      }
    };
  }
}

function workloadQueueName(key = '') {
  return String(key).toLowerCase().includes('futures:trigger') ? 'futures_trigger' : 'scheduler';
}

export const schedulerWorkloadCoordinator = new SchedulerWorkloadCoordinator();
export const futuresTriggerWorkloadCoordinator = new SchedulerWorkloadCoordinator({ maxQueue: 3 });

export function getSchedulerWorkloadCoordinator(key = '') {
  return String(key).toLowerCase() === 'radar:futures:trigger'
    ? futuresTriggerWorkloadCoordinator
    : schedulerWorkloadCoordinator;
}
