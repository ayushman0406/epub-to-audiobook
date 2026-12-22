/** A voice's recording of the sample line: whose it is, and the seconds at which each sentence starts. */
export interface Sample {
  name: string;
  starts: number[];
}

/** A button that plays a recording of the sample line (SampleLine.astro) and marks the sentence being spoken. */
export class SamplePlayer {
  /** Called just before it plays. */
  onplay: () => void = () => {};

  readonly #audio: HTMLAudioElement;
  readonly #button: HTMLButtonElement;
  readonly #line: HTMLElement;
  #sample: Sample;

  constructor(audio: HTMLAudioElement, button: HTMLButtonElement, line: HTMLElement, sample: Sample) {
    this.#audio = audio;
    this.#button = button;
    this.#line = line;
    this.#sample = sample;
    button.addEventListener('click', () => (this.playing ? this.stop() : this.play()));
    for (const type of ['play', 'pause']) audio.addEventListener(type, () => this.#label());
    audio.addEventListener('ended', () => this.stop());
  }

  get playing() {
    return !this.#audio.paused;
  }

  /** Puts another voice's recording behind the same button. */
  use(sample: Sample, src: string) {
    this.#sample = sample;
    this.#audio.src = src;
    this.#label();
    this.#show();
  }

  play() {
    this.onplay();
    this.#show();
    void this.#audio.play().then(() => this.#follow(), () => this.#label());
  }

  stop() {
    this.#audio.pause();
    this.#audio.currentTime = 0;
    this.#mark();
  }

  #follow() {
    if (!this.playing) return;
    // Hidden: a book has been opened, and its own voice comes next.
    if (this.#line.offsetParent === null) return this.stop();
    this.#mark();
    requestAnimationFrame(() => this.#follow());
  }

  #show() {
    this.#line.querySelector('.name')!.textContent = this.#sample.name;
    this.#mark();
  }

  #mark() {
    const now = this.#sample.starts.findLastIndex((start) => this.#audio.currentTime >= start);
    this.#line.querySelectorAll('.sentence').forEach((sentence, i) => sentence.classList.toggle('spoken', i === now));
  }

  #label() {
    this.#button.classList.toggle('playing', this.playing);
    this.#button.setAttribute('aria-label', `${this.playing ? 'Stop' : 'Hear'} ${this.#sample.name}`);
  }
}
