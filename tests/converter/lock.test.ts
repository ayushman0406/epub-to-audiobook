import { describe, expect, it } from 'vitest';
import { lockJob } from '../../src/lib/converter/lock';

describe('lockJob', () => {
  it('lets one holder at a time have a job, and the next one once it is let go', async () => {
    const first = await lockJob(navigator.locks, 'job-a');
    expect(first).not.toBeNull();
    expect(await lockJob(navigator.locks, 'job-a')).toBeNull();
    const other = await lockJob(navigator.locks, 'job-b');
    expect(other).not.toBeNull();
    await other!.release();
    await first!.release();
    const again = await lockJob(navigator.locks, 'job-a');
    expect(again).not.toBeNull();
    await again!.release();
  });

  it('is free for the next holder once release has resolved', async () => {
    const lock = await lockJob(navigator.locks, 'job-c');
    await lock!.release();
    const { held = [] } = await navigator.locks.query();
    expect(held.map(({ name }) => name)).not.toContain('audiobook-job-job-c');
  });

  it('gives every job where the browser has no locks', async () => {
    const lock = await lockJob(undefined, 'job-a');
    expect(lock).not.toBeNull();
    await lock!.release();
  });
});
