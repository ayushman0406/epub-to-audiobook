/** `release` resolves once the job is free for the next holder. */
export interface JobLock { release(): Promise<void> }

/**
 * Takes a job for this tab with the Web Locks API, so that two tabs never make the same book. Gives null when another
 * tab has it. Browsers without the API get every job.
 */
export function lockJob(locks: LockManager | undefined, jobId: string): Promise<JobLock | null> {
  if (!locks) return Promise.resolve({ release: async () => {} });
  return new Promise((resolve, reject) => {
    let letGo!: () => void;
    const held = new Promise<void>((resolve) => (letGo = resolve));
    const request: Promise<void> = locks.request(`audiobook-job-${jobId}`, { ifAvailable: true }, (lock) => {
      if (!lock) return resolve(null);
      resolve({
        release: () => {
          letGo();
          return request;
        },
      });
      return held;
    });
    request.catch(reject);
  });
}
