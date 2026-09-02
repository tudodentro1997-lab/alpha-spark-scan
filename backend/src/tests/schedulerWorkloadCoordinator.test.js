import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SchedulerWorkloadCoordinator,
  futuresTriggerWorkloadCoordinator,
  getSchedulerWorkloadCoordinator,
  schedulerWorkloadCoordinator
} from '../services/schedulerWorkloadCoordinator.js';

const deferred = () => {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
};

test('SchedulerWorkloadCoordinator serializes heavy tasks and honors queued priority', async () => {
  const coordinator = new SchedulerWorkloadCoordinator();
  const gate = deferred();
  const order = [];

  const active = coordinator.enqueue({
    key: 'radar:watcher',
    priority: 70,
    task: async () => {
      order.push('watcher:start');
      await gate.promise;
      order.push('watcher:end');
    }
  });
  const traditional = coordinator.enqueue({
    key: 'scan:traditional',
    priority: 10,
    task: async () => order.push('traditional')
  });
  const futures = coordinator.enqueue({
    key: 'scan:futures',
    priority: 100,
    task: async () => order.push('futures')
  });

  await Promise.resolve();
  assert.deepEqual(order, ['watcher:start']);
  gate.resolve();
  await Promise.all([active, traditional, futures]);
  assert.deepEqual(order, ['watcher:start', 'watcher:end', 'futures', 'traditional']);
});

test('SchedulerWorkloadCoordinator deduplicates an active or queued key', async () => {
  const coordinator = new SchedulerWorkloadCoordinator();
  const gate = deferred();
  const first = coordinator.enqueue({
    key: 'scan:futures',
    priority: 100,
    task: async () => gate.promise
  });

  const duplicate = await coordinator.enqueue({
    key: 'scan:futures',
    priority: 100,
    task: async () => assert.fail('duplicate task must not run')
  });

  assert.equal(duplicate.skipped, true);
  assert.equal(duplicate.reason, 'WORKLOAD_ALREADY_RUNNING_OR_QUEUED');
  gate.resolve();
  await first;
  assert.equal(coordinator.getStatus().stats.deduplicated, 1);
});

test('SchedulerWorkloadCoordinator releases the queue after a task failure', async () => {
  const coordinator = new SchedulerWorkloadCoordinator();
  const failed = coordinator.enqueue({
    key: 'broken',
    priority: 100,
    task: async () => { throw new Error('expected'); }
  });
  const recovered = coordinator.enqueue({
    key: 'recovered',
    priority: 10,
    task: async () => 'ok'
  });

  await assert.rejects(failed, /expected/);
  assert.equal(await recovered, 'ok');
  assert.equal(coordinator.getStatus().active, null);
  assert.equal(coordinator.getStatus().stats.failed, 1);
});

test('Futures trigger uses an independent serial lane from discovery', async () => {
  assert.strictEqual(getSchedulerWorkloadCoordinator('scan:futures'), schedulerWorkloadCoordinator);
  assert.strictEqual(
    getSchedulerWorkloadCoordinator('radar:futures:trigger'),
    futuresTriggerWorkloadCoordinator
  );

  const discovery = new SchedulerWorkloadCoordinator();
  const trigger = new SchedulerWorkloadCoordinator();
  const gate = deferred();
  const order = [];
  const discoveryRun = discovery.enqueue({
    key: 'scan:futures',
    priority: 100,
    task: async () => {
      order.push('discovery:start');
      await gate.promise;
      order.push('discovery:end');
    }
  });
  const triggerRun = trigger.enqueue({
    key: 'radar:futures:trigger',
    priority: 110,
    task: async () => order.push('trigger')
  });

  await triggerRun;
  assert.deepEqual(order, ['discovery:start', 'trigger']);
  gate.resolve();
  await discoveryRun;
  assert.deepEqual(order, ['discovery:start', 'trigger', 'discovery:end']);
});

test('SchedulerWorkloadCoordinator reports queue wait and runtime separately', async () => {
  const coordinator = new SchedulerWorkloadCoordinator();
  await coordinator.enqueue({ key: 'metrics', task: async () => 'ok' });
  const status = coordinator.getStatus();

  assert.equal(status.stats.started, 1);
  assert.equal(status.stats.completed, 1);
  assert.ok(status.stats.averageQueueWaitMs >= 0);
  assert.ok(status.stats.averageRuntimeMs >= 0);
});
