/** The parts of HTMLAudioElement the player uses. */
export interface AudioLike {
  src: string;
  currentTime: number;
  readonly paused: boolean;
  play(): Promise<void>;
  pause(): void;
  addEventListener(type: 'ended' | 'error', callback: () => void): void;
}

export interface PartSource {
  total: number;
  isReady(index: number): boolean;
  blob(index: number): Promise<Blob>;
}

export type PlayerState = 'idle' | 'playing' | 'paused' | 'waiting' | 'ended';

const objectUrls = { create: (blob: Blob) => URL.createObjectURL(blob), revoke: (url: string) => URL.revokeObjectURL(url) };

/**
 * Plays a book's finished parts one after another through one audio element, which a browser that let it play once lets
 * go on playing. Every part ends in a pause, so the switch falls in silence.
 */
export class PartPlayer {
  #state: PlayerState = 'idle';
  #part = 0;
  /** The part in the audio element, if it loaded. */
  #loaded?: number;
  #url?: string;
  /** Counts the requests to play, so that an older one still loading gives way. */
  #request = 0;

  constructor(
    private readonly audio: AudioLike,
    private readonly source: PartSource,
    private readonly urls = objectUrls,
  ) {
    audio.addEventListener('ended', () => this.#ended());
    audio.addEventListener('error', () => this.#broken());
  }

  get state() {
    return this.#state;
  }

  get part() {
    return this.#part;
  }

  /** Plays a part from its start. Without one it goes on where it was paused, or starts again from the first part. */
  play(fromPart?: number): Promise<void> {
    if (fromPart !== undefined) return this.#go(fromPart);
    if (this.#state === 'paused') return this.#loaded === this.#part ? this.#carryOn() : this.#go(this.#part);
    if (this.#state === 'idle' || this.#state === 'ended') return this.#go(0);
    return Promise.resolve();
  }

  pause() {
    if (this.#state !== 'playing' && this.#state !== 'waiting') return;
    this.#request++;
    this.audio.pause();
    this.#state = 'paused';
  }

  /** Call when a part is made: the player may be waiting for it. */
  partReady(index: number) {
    if (this.#state === 'waiting' && index === this.#part) void this.#go(index);
  }

  async #go(index: number) {
    const request = ++this.#request;
    this.#part = index;
    if (!this.source.isReady(index)) {
      this.audio.pause();
      this.#state = 'waiting';
      return;
    }
    this.#state = 'playing';
    let blob: Blob;
    try {
      blob = await this.source.blob(index);
    } catch {
      // Gone from storage, as when the book was deleted meanwhile.
      if (request === this.#request) this.#state = 'paused';
      return;
    }
    if (request !== this.#request) return;
    const old = this.#url;
    this.#url = this.urls.create(blob);
    this.audio.src = this.#url;
    this.#loaded = index;
    try {
      await this.#start(request);
    } finally {
      if (old) this.urls.revoke(old);
    }
  }

  #carryOn() {
    return this.#start(++this.#request);
  }

  async #start(request: number) {
    this.#state = 'playing';
    try {
      await this.audio.play();
    } catch {
      // The browser wants a press of Play first, or a newer request took over.
      if (request === this.#request) this.#state = 'paused';
    }
  }

  /** Moves on whatever the state says: the audio element's own controls may have played it after a pause here. */
  #ended() {
    if (this.#part + 1 < this.source.total) void this.#go(this.#part + 1);
    else this.#state = 'ended';
  }

  #broken() {
    if (this.#state !== 'playing') return;
    this.#request++;
    this.#loaded = undefined;
    this.#state = 'paused';
  }
}
