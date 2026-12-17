import { describe, expect, it } from 'vitest';
import { type AudioLike, PartPlayer } from '../../src/lib/player/part-player';

class FakeAudio implements AudioLike {
  src = '';
  currentTime = 0;
  paused = true;
  /** The sources it played, in order. */
  readonly played: string[] = [];
  refuse = false;
  /** play() waits for this, and fails as a browser does when the source changes meanwhile. */
  loading = Promise.resolve();
  readonly #listeners = { ended: [] as (() => void)[], error: [] as (() => void)[] };

  async play() {
    if (this.refuse) throw new DOMException('Not allowed.', 'NotAllowedError');
    const src = this.src;
    await this.loading;
    if (this.src !== src) throw new DOMException('The play() request was interrupted by a new load request.', 'AbortError');
    this.paused = false;
    this.played.push(src);
  }

  pause() {
    this.paused = true;
  }

  addEventListener(type: 'ended' | 'error', callback: () => void) {
    this.#listeners[type].push(callback);
  }

  fire(type: 'ended' | 'error') {
    this.paused = true;
    for (const callback of this.#listeners[type]) callback();
  }
}

/** Waits for the blobs and play() calls already started. */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

function setup({ total = 3, ready = [0, 1, 2], slow = new Map<number, Promise<void>>(), unreadable = new Set<number>() } = {}) {
  const audio = new FakeAudio();
  const readyParts = new Set(ready);
  const created: string[] = [];
  const revoked: string[] = [];
  const player = new PartPlayer(
    audio,
    {
      total,
      isReady: (index) => readyParts.has(index),
      blob: async (index) => {
        await slow.get(index);
        if (unreadable.has(index)) throw new DOMException('A requested file or directory could not be found.', 'NotFoundError');
        return new Blob([], { type: `audio/part-${index}` });
      },
    },
    {
      create: (blob) => created[created.push(`blob:${blob.type.slice('audio/'.length)}`) - 1]!,
      revoke: (url) => void revoked.push(url),
    },
  );
  return { audio, player, readyParts, created, revoked };
}

describe('PartPlayer', () => {
  it('plays the first part, then the next when it ends', async () => {
    const { audio, player } = setup();
    await player.play();
    expect(audio.played).toEqual(['blob:part-0']);
    expect(player.state).toBe('playing');
    audio.fire('ended');
    await settle();
    expect(audio.played).toEqual(['blob:part-0', 'blob:part-1']);
    expect(player.part).toBe(1);
    expect(player.state).toBe('playing');
  });

  it('waits at a part that is not made yet, and starts it once it is', async () => {
    const { audio, player, readyParts } = setup({ ready: [0] });
    await player.play();
    audio.fire('ended');
    await settle();
    expect(player.state).toBe('waiting');
    expect(player.part).toBe(1);
    player.partReady(2);
    await settle();
    expect(audio.played).toEqual(['blob:part-0']);
    expect(player.part).toBe(1);
    readyParts.add(1);
    player.partReady(1);
    await settle();
    expect(audio.played).toEqual(['blob:part-0', 'blob:part-1']);
    expect(player.state).toBe('playing');
  });

  it('waits when asked to play from a part that is not made yet', async () => {
    const { audio, player } = setup({ ready: [0] });
    await player.play();
    await player.play(2);
    expect(player.state).toBe('waiting');
    expect(audio.paused).toBe(true);
    expect(audio.played).toEqual(['blob:part-0']);
  });

  it('ends after the last part', async () => {
    const { audio, player } = setup({ total: 2, ready: [0, 1] });
    await player.play();
    audio.fire('ended');
    await settle();
    audio.fire('ended');
    await settle();
    expect(player.state).toBe('ended');
    expect(audio.played).toEqual(['blob:part-0', 'blob:part-1']);
  });

  it('lets go of each part once the next one plays', async () => {
    const { audio, player, readyParts, revoked } = setup({ ready: [0] });
    await player.play();
    audio.fire('ended');
    await settle();
    expect(revoked).toEqual([]);
    readyParts.add(1);
    player.partReady(1);
    await settle();
    expect(revoked).toEqual(['blob:part-0']);
  });

  it('jumps to the part asked for', async () => {
    const { audio, player } = setup();
    await player.play();
    await player.play(2);
    expect(player.part).toBe(2);
    expect(audio.played).toEqual(['blob:part-0', 'blob:part-2']);
  });

  it('carries on where it was after a pause, without loading the part again', async () => {
    const { audio, player, created } = setup();
    await player.play(1);
    player.pause();
    expect(player.state).toBe('paused');
    expect(audio.paused).toBe(true);
    await player.play();
    expect(player.state).toBe('playing');
    expect(audio.played).toEqual(['blob:part-1', 'blob:part-1']);
    expect(created).toEqual(['blob:part-1']);
  });

  it("doesn't start a part that arrives while paused", async () => {
    const { audio, player, readyParts } = setup({ ready: [0] });
    await player.play();
    audio.fire('ended');
    await settle();
    player.pause();
    readyParts.add(1);
    player.partReady(1);
    await settle();
    expect(player.state).toBe('paused');
    expect(audio.played).toEqual(['blob:part-0']);
  });

  it('plays the part asked for last when an earlier one is still loading', async () => {
    let arrive = () => {};
    const { audio, player } = setup({ slow: new Map([[0, new Promise<void>((resolve) => (arrive = resolve))]]) });
    const first = player.play(0);
    await player.play(2);
    arrive();
    await first;
    expect(audio.played).toEqual(['blob:part-2']);
    expect(player.part).toBe(2);
  });

  it("doesn't start a part that was still loading when paused", async () => {
    let arrive = () => {};
    const { audio, player } = setup({ slow: new Map([[0, new Promise<void>((resolve) => (arrive = resolve))]]) });
    const first = player.play();
    player.pause();
    arrive();
    await first;
    expect(player.state).toBe('paused');
    expect(audio.played).toEqual([]);
    await player.play();
    expect(audio.played).toEqual(['blob:part-0']);
  });

  it('stays playing when an older play() is cut short by a newer part', async () => {
    let loaded = () => {};
    const { audio, player } = setup();
    audio.loading = new Promise((resolve) => (loaded = resolve));
    const first = player.play(0);
    await settle();
    const second = player.play(2);
    await settle();
    loaded();
    await Promise.all([first, second]);
    expect(audio.played).toEqual(['blob:part-2']);
    expect(player.state).toBe('playing');
  });

  it("moves on when a part ends that was played from the audio element's own controls after a pause", async () => {
    const { audio, player } = setup();
    await player.play();
    player.pause();
    await audio.play();
    audio.fire('ended');
    await settle();
    expect(player.part).toBe(1);
    expect(player.state).toBe('playing');
  });

  it("pauses when the next part can't be read, as when the book was deleted meanwhile", async () => {
    const { audio, player } = setup({ unreadable: new Set([1]) });
    await player.play();
    audio.fire('ended');
    await settle();
    expect(player.state).toBe('paused');
    expect(player.part).toBe(1);
    expect(audio.played).toEqual(['blob:part-0']);
  });

  it('pauses when the browser refuses to play', async () => {
    const { audio, player } = setup();
    audio.refuse = true;
    await player.play();
    expect(player.state).toBe('paused');
    audio.refuse = false;
    await player.play();
    expect(player.state).toBe('playing');
  });

  it('keeps waiting for the next part when the part that ended reports an error', async () => {
    const { audio, player, readyParts } = setup({ ready: [0] });
    await player.play();
    audio.fire('ended');
    await settle();
    audio.fire('error');
    expect(player.state).toBe('waiting');
    readyParts.add(1);
    player.partReady(1);
    await settle();
    expect(audio.played).toEqual(['blob:part-0', 'blob:part-1']);
  });

  it('pauses when the audio breaks, and loads the part again on play', async () => {
    const { audio, player, created } = setup();
    await player.play();
    audio.fire('error');
    expect(player.state).toBe('paused');
    await player.play();
    expect(player.state).toBe('playing');
    expect(created).toEqual(['blob:part-0', 'blob:part-0']);
  });
});
