import { describe, expect, it } from 'vitest';
import { BYTES_PER_AUDIO_SECOND, checkStorage } from '../../src/lib/render/storage-check';

/** 600 MB free. Pass a method as undefined to leave it out. */
function storage(methods: { persist?: (() => Promise<boolean>) | undefined; estimate?: (() => Promise<StorageEstimate>) | undefined } = {}) {
  return { persist: async () => true, estimate: async () => ({ quota: 1_000_000_000, usage: 400_000_000 }), ...methods } as unknown as StorageManager;
}

describe('checkStorage', () => {
  it('says there is enough when the free space covers the need', async () => {
    expect(await checkStorage({ storage: storage() }, 600_000_000)).toEqual({ persisted: true, enough: true, availableBytes: 600_000_000 });
  });

  it('says how much there is when it falls short', async () => {
    expect(await checkStorage({ storage: storage() }, 600_000_001)).toEqual({ persisted: true, enough: false, availableBytes: 600_000_000 });
  });

  it('says nothing is free when the browser has used more than it allows', async () => {
    const estimate = async () => ({ quota: 100, usage: 150 });
    expect(await checkStorage({ storage: storage({ estimate }) }, 1)).toEqual({ persisted: true, enough: false, availableBytes: 0 });
  });

  it("assumes there's enough without navigator.storage", async () => {
    expect(await checkStorage({}, 600_000_000)).toEqual({ persisted: false, enough: true });
  });

  it('still checks the space when persistence is missing, refused or fails', async () => {
    for (const persist of [undefined, async () => false, async () => Promise.reject(new Error('No.'))]) {
      expect(await checkStorage({ storage: storage({ persist }) }, 1)).toEqual({ persisted: false, enough: true, availableBytes: 600_000_000 });
    }
  });

  it("assumes there's enough when the browser won't say how much is free", async () => {
    for (const estimate of [undefined, async () => ({}), async () => ({ quota: 1_000 }), async () => Promise.reject(new Error('No.'))]) {
      expect(await checkStorage({ storage: storage({ estimate }) }, 600_000_000)).toEqual({ persisted: true, enough: true });
    }
  });

  it('counts 48 kbps, so a 10-hour book needs about 220 MB', () => {
    expect(10 * 3600 * BYTES_PER_AUDIO_SECOND).toBe(216_000_000);
  });
});
