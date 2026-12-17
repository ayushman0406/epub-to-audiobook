/** What a second of audio takes up at 48 kbps. */
export const BYTES_PER_AUDIO_SECOND = 6_000;

/**
 * Asks the browser to keep this site's files when the disk runs low, and says whether the free space covers what a book
 * needs. Where the browser won't say, it assumes there is enough: saving a part will tell if there isn't.
 */
export async function checkStorage(
  nav: { storage?: StorageManager },
  neededBytes: number,
): Promise<{ persisted: boolean; enough: boolean; availableBytes?: number }> {
  const { storage } = nav;
  if (!storage) return { persisted: false, enough: true };
  const persisted = (await storage.persist?.().catch(() => false)) ?? false;
  const { quota, usage } = (await storage.estimate?.().catch(() => undefined)) ?? {};
  if (quota === undefined || usage === undefined) return { persisted, enough: true };
  const availableBytes = Math.max(0, quota - usage);
  return { persisted, enough: availableBytes >= neededBytes, availableBytes };
}
