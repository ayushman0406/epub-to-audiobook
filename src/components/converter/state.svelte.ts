import { SAMPLE_RATE } from '../../lib/audio/pcm';
import { BookError } from '../../lib/book/errors';
import { readBook } from '../../lib/book/read-book';
import type { Book } from '../../lib/book/types';
import { lockJob } from '../../lib/converter/lock';
import { type ChapterStats, chapterStats, tickedTotals } from '../../lib/converter/stats';
import { tickedOpening } from '../../lib/converter/text';
import { prepareVoice, VOICE_MESSAGES, VoiceSetupFailed } from '../../lib/converter/voice-setup';
import { formatBytes, isLongBook, isOtherLanguage, LANGUAGE_WARNING, LONG_BOOK_WARNING } from '../../lib/converter/wording';
import { exportM4b, exportMp3Zip, partPlaybackBlob } from '../../lib/export/export';
import { loadPdfjs } from '../../lib/pdf/pdfjs-browser';
import { estimateAudioSeconds, estimateWallSeconds, pagesFor, type Throughput } from '../../lib/plan/estimate';
import { type AudioFormat, createJob, type JobRecord, type JobSettings, type PartMeta, sha256Hex } from '../../lib/plan/job';
import { PartPlayer, type PlayerState } from '../../lib/player/part-player';
import { JobRunner, type RenderBackend, type RunnerState } from '../../lib/render/job-runner';
import { BYTES_PER_AUDIO_SECOND, checkStorage } from '../../lib/render/storage-check';
import { RenderWorkerClient } from '../../lib/render/worker-client';
import type { JobStore, JobSummary } from '../../lib/store/job-store';
import { MemoryJobStore } from '../../lib/store/memory-store';
import { openJobStore } from '../../lib/store/opfs-store';
import { MODEL_DOWNLOAD_MB, pickDevice } from '../../lib/tts/device';
import { DEFAULT_SPEED, DEFAULT_VOICE, type VoiceId } from '../../lib/tts/voices';

type Device = 'webgpu' | 'wasm';
export type Phase = 'choose' | 'reading' | 'preview' | 'making';
export type VoiceStatus = 'idle' | 'downloading' | 'testing' | 'ready' | 'failed';

export const MESSAGES = {
  readFailed: 'Something went wrong while reading this file. Reload the page and try again.',
  sampleFailed: "The sample didn't load. Check your connection and try again.",
  privateWindow: "This browser won't keep the audio if you close the tab (a private window?). Keep it open until you download.",
  resumeOffer: "You've started this book before. Continue where it stopped?",
  madeBefore: "You've made this book before.",
  startFailed: 'Something went wrong getting this book ready. Try again.',
  exportFailed: "We couldn't put the file together. Try again.",
  previewFailed: "The voice couldn't read a sample of your book. Try again.",
  voiceSampleFailed: "This voice's sample didn't play.",
  deleteLocked: "This book is being made in another tab, so it can't be deleted now.",
  deleteFailed: "We couldn't delete this book. Try again.",
  openFailed: "We couldn't open this book. Try again.",
  keepOpen: 'Keep this tab open. A sleeping laptop stops the work.',
} as const;

const SAMPLE = { url: '/sample/five-fables.pdf', name: 'five-fables.pdf' };
/** Characters of the book read to time this computer, and read to the visitor by "Hear it". */
const TEST_CHARS = 300;
const PREVIEW_CHARS = 250;
/** Room for the file itself and the odd part made twice. */
const SPACE_MARGIN = 1.1;

const makeWorker = () => new Worker(new URL('../../workers/render.worker.ts', import.meta.url), { type: 'module' });

/** `?device=wasm` or `?device=webgpu` in the address picks the device, for tests. */
function deviceAsked(): Device | undefined {
  const asked = new URLSearchParams(location.search).get('device');
  return asked === 'webgpu' || asked === 'wasm' ? asked : undefined;
}

function isPhone(): boolean {
  const hints = (navigator as Navigator & { userAgentData?: { mobile: boolean } }).userAgentData;
  return hints ? hints.mobile : /Android|iPhone|iPod|Mobile/i.test(navigator.userAgent);
}

function saveFile(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement('a'), { href: url, download: fileName });
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers cancel the download when the address goes at once.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const blobOf = (bytes: Uint8Array, type: string) => new Blob([bytes as Uint8Array<ArrayBuffer>], { type });

/**
 * The converter's whole flow: choosing a file, the preview, the voice download and timing, making the parts, listening,
 * the download and the saved books. The components only show it.
 */
export class Converter {
  phase = $state<Phase>('choose');
  fileName = $state('');
  readError = $state('');

  book = $state.raw<Book | undefined>(undefined);
  fileHash = $state('');
  stats = $state.raw<ChapterStats[]>([]);
  title = $state('');
  author = $state('');
  ticked = $state<boolean[]>([]);
  voice = $state<VoiceId>(DEFAULT_VOICE);
  speed = $state<number>(DEFAULT_SPEED);
  format = $state<AudioFormat>('m4b');
  coverUrl = $state<string | undefined>(undefined);
  showDropped = $state(false);

  voiceStatus = $state<VoiceStatus>('idle');
  voiceError = $state('');
  device = $state<Device>('wasm');
  downloadedMb = $state(0);
  /** How fast the voice ran in the timing test. */
  throughput = $state.raw<Throughput | undefined>(undefined);
  /** Whether the browser keeps the audio after the tab is closed. Unknown until the voice is loaded. */
  persistent = $state<boolean | undefined>(undefined);
  previewing = $state(false);
  previewError = $state('');

  job = $state.raw<JobRecord | undefined>(undefined);
  done = $state.raw<ReadonlySet<number>>(new Set());
  runnerState = $state<RunnerState>('idle');
  runnerMessage = $state('');
  /** How fast the parts made so far went, since the start or since the switch to WASM. */
  partTotals = $state.raw<Throughput | undefined>(undefined);
  startError = $state('');
  announcement = $state('');
  spaceWarning = $state('');
  exporting = $state(false);
  exportError = $state('');

  playerState = $state<PlayerState>('idle');
  playingPart = $state(0);
  playedSeconds = $state(0);

  saved = $state.raw<JobSummary[]>([]);
  savedError = $state('');
  /** The job left with "Start over", which the visitor knows about. */
  #leftJob = $state('');

  tickedCount = $derived(this.ticked.filter(Boolean).length);
  tickedSize = $derived(tickedTotals(this.stats, this.ticked));
  audioSeconds = $derived(estimateAudioSeconds(this.tickedSize.words, this.speed));
  pages = $derived(this.book ? pagesFor(this.book) : 0);
  wallSeconds = $derived(this.throughput && this.tickedSize.chars > 0 ? estimateWallSeconds(this.tickedSize.chars, this.throughput) : undefined);
  warnings = $derived(this.book
    ? [...(isOtherLanguage(this.book.language) ? [LANGUAGE_WARNING] : []), ...(isLongBook(this.pages, this.audioSeconds) ? [LONG_BOOK_WARNING] : [])]
    : []);
  /** The newest saved job for the file just read, unless the visitor has just left it. */
  resumeOffer = $derived(this.phase === 'preview' && this.fileHash
    ? this.saved.find(({ job }) => job.fileHash === this.fileHash && job.jobId !== this.#leftJob)
    : undefined);
  /** The saved books other than the one open. */
  otherSaved = $derived(this.saved.filter(({ job }) => job.jobId !== this.job?.jobId));
  isDone = $derived(this.job !== undefined && this.done.size === this.job.parts.length);
  /** Parts ready to hear from the start without a gap. */
  readyRun = $derived.by(() => {
    let count = 0;
    while (this.done.has(count)) count++;
    return count;
  });
  secondsLeft = $derived.by(() => {
    const rate = this.partTotals && this.partTotals.chars > 0 ? this.partTotals : this.throughput;
    if (!this.job || !rate) return undefined;
    const left = this.job.parts.reduce((sum, part) => (this.done.has(part.index) ? sum : sum + part.chars), 0);
    return estimateWallSeconds(left, rate);
  });
  dropStatus = $derived(this.phase === 'reading' ? `Reading ${this.fileName}…` : this.readError && this.fileName ? `Couldn't read ${this.fileName}.` : '');
  downloadText = $derived.by(() => {
    const size = MODEL_DOWNLOAD_MB[this.device];
    if (this.downloadedMb >= size) return 'Getting the voice ready…';
    return this.downloadedMb > 0
      ? `Downloading the voice: ${this.downloadedMb} of ${size} MB. This happens once per browser.`
      : `Downloading the voice (${size} MB). This happens once per browser.`;
  });

  #client?: RenderWorkerClient;
  /** Where jobs are kept: the browser's private file system, or memory where the browser keeps no files. */
  #store: JobStore | null = null;
  #voiceStarted = false;
  /** The device to try first: the graphics chip where there is one. */
  #preferredDevice: Device = 'wasm';
  readonly #voiceReady: Promise<void>;
  #markVoiceReady = () => {};
  #creating = false;
  #runner?: JobRunner;
  /** A runner letting go of its job, which a new runner for the same job waits for. */
  #stopping: Promise<void> = Promise.resolve();
  #player?: PartPlayer;
  /** The parts made, as the store and the runner see them. */
  #metas = new Map<number, PartMeta>();
  #mediaChapter = -1;
  #previewContext?: AudioContext;
  #previewSource?: AudioBufferSourceNode;
  #voiceSample?: HTMLAudioElement;

  constructor(defaultFormat: AudioFormat) {
    this.format = defaultFormat;
    this.#voiceReady = new Promise((resolve) => (this.#markVoiceReady = resolve));
  }

  get #worker(): RenderWorkerClient {
    return (this.#client ??= new RenderWorkerClient(makeWorker));
  }

  async init() {
    const store = await openJobStore('main');
    if (!this.#store) this.#store = store ?? this.#forgetfulStore();
    await this.refreshSaved();
  }

  dispose() {
    void this.#runner?.stop();
    this.#client?.terminate();
    void this.#previewContext?.close();
    if (this.coverUrl) URL.revokeObjectURL(this.coverUrl);
  }

  // Choosing a book

  async choose(file: File | undefined) {
    if (!file || this.phase === 'reading' || this.phase === 'making') return;
    this.phase = 'reading';
    this.fileName = file.name;
    this.readError = '';
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      // The hash goes first: digest() copies the bytes before pdf.js may hand them to its worker.
      const [fileHash, book] = await Promise.all([sha256Hex(bytes), readBook(bytes, file.name, { loadPdfjs, renderCover: true })]);
      this.#show(book, fileHash);
    } catch (error) {
      if (!(error instanceof BookError)) console.error(error);
      this.readError = error instanceof BookError ? error.message : MESSAGES.readFailed;
      this.phase = 'choose';
    }
  }

  async trySample() {
    if (this.phase === 'reading' || this.phase === 'making') return;
    try {
      const response = await fetch(SAMPLE.url);
      if (!response.ok) throw new Error(`${response.status} for ${SAMPLE.url}`);
      await this.choose(new File([await response.blob()], SAMPLE.name, { type: 'application/pdf' }));
    } catch (error) {
      console.error(error);
      this.fileName = SAMPLE.name;
      this.readError = MESSAGES.sampleFailed;
      this.phase = 'choose';
    }
  }

  chooseAnother() {
    if (this.phase !== 'preview') return;
    this.book = undefined;
    this.stats = [];
    this.ticked = [];
    this.fileHash = '';
    this.#setCover(undefined);
    this.fileName = '';
    this.readError = '';
    this.phase = 'choose';
  }

  #show(book: Book, fileHash: string) {
    this.book = book;
    this.fileHash = fileHash;
    this.stats = chapterStats(book);
    this.title = book.title;
    this.author = book.author;
    this.ticked = book.chapters.map(({ matter }) => !matter);
    this.showDropped = false;
    this.#setCover(book.cover && blobOf(book.cover.bytes, book.cover.mimeType));
    this.phase = 'preview';
    void this.#startVoice();
  }

  #setCover(cover: Blob | undefined) {
    if (this.coverUrl) URL.revokeObjectURL(this.coverUrl);
    this.coverUrl = cover && URL.createObjectURL(cover);
  }

  // The voice

  async #startVoice() {
    if (this.#voiceStarted) return;
    this.#voiceStarted = true;
    this.voiceStatus = 'downloading';
    this.#preferredDevice = deviceAsked() ?? (await pickDevice(navigator as Parameters<typeof pickDevice>[0]));
    await this.#setUpVoice(this.#preferredDevice);
  }

  /** Starts again from the graphics chip, if there is one: the connection may be back. */
  retryVoice() {
    if (this.voiceStatus === 'failed') void this.#setUpVoice(this.#preferredDevice);
  }

  async #setUpVoice(device: Device) {
    this.device = device;
    this.voiceStatus = 'downloading';
    this.voiceError = '';
    this.downloadedMb = 0;
    try {
      const ready = await prepareVoice(this.#worker, {
        device,
        text: this.#testText(),
        voice: this.voice,
        speed: this.speed,
        onDevice: (now) => {
          this.device = now;
          this.voiceStatus = 'downloading';
          this.downloadedMb = 0;
        },
        onProgress: (loaded, total) => this.#downloaded(loaded, total),
        onTesting: () => (this.voiceStatus = 'testing'),
      });
      this.device = ready.device;
      this.throughput = ready.throughput;
      this.#setPersistent(ready.persistent);
      this.voiceStatus = 'ready';
      this.#markVoiceReady();
    } catch (error) {
      if (!(error instanceof VoiceSetupFailed)) console.error(error);
      this.voiceError = error instanceof VoiceSetupFailed ? error.message : VOICE_MESSAGES.download;
      this.voiceStatus = 'failed';
    }
  }

  /** Thousands of these come per download; the page only changes when the megabytes do. */
  #downloaded(loaded: number, total: number) {
    const size = MODEL_DOWNLOAD_MB[this.device];
    this.downloadedMb = total > 0 ? Math.min(size, Math.round((loaded / total) * size)) : 0;
  }

  #testText(): string {
    const text = this.book
      ? tickedOpening(this.stats.map(({ blocks }) => blocks), this.ticked, TEST_CHARS)
      : tickedOpening([(this.job?.parts.slice(0, 3) ?? []).flatMap(({ blocks }) => blocks)], [true], TEST_CHARS);
    return text || 'This is how the voice sounds.';
  }

  #setPersistent(persistent: boolean) {
    this.persistent = persistent;
    if (!persistent && !(this.#store instanceof MemoryJobStore)) {
      this.#store = new MemoryJobStore();
      this.saved = [];
    }
  }

  #forgetfulStore(): JobStore {
    this.persistent = false;
    return new MemoryJobStore();
  }

  /** Plays the voice: the sample file until the voice is downloaded, then the opening of the visitor's own book. */
  hearIt() {
    if (this.previewing) return;
    this.previewError = '';
    this.#stopPreview();
    if (this.voiceStatus !== 'ready') {
      const sample = (this.#voiceSample ??= new Audio());
      sample.src = `/voices/${this.voice}.mp3`;
      sample.play().catch(() => (this.previewError = MESSAGES.voiceSampleFailed));
      return;
    }
    // Made during the press, so that browsers let it play.
    const context = (this.#previewContext ??= new AudioContext({ sampleRate: SAMPLE_RATE }));
    void context.resume();
    void this.#playPreview(context);
  }

  async #playPreview(context: AudioContext) {
    this.previewing = true;
    try {
      const text = tickedOpening(this.stats.map(({ blocks }) => blocks), this.ticked, PREVIEW_CHARS);
      const pcm = await this.#worker.preview(text, this.voice, this.speed);
      const buffer = context.createBuffer(1, pcm.length, SAMPLE_RATE);
      buffer.copyToChannel(pcm as Float32Array<ArrayBuffer>, 0);
      const source = context.createBufferSource();
      source.buffer = buffer;
      source.connect(context.destination);
      source.start();
      this.#previewSource = source;
    } catch (error) {
      console.error(error);
      this.previewError = MESSAGES.previewFailed;
    } finally {
      this.previewing = false;
    }
  }

  #stopPreview() {
    this.#voiceSample?.pause();
    try {
      this.#previewSource?.stop();
    } catch {
      // It had not started.
    }
    this.#previewSource = undefined;
  }

  // Making the audiobook

  async make() {
    const book = this.book;
    if (!book || this.phase !== 'preview' || this.tickedCount === 0 || this.#creating) return;
    this.#creating = true;
    try {
      this.#stopPreview();
      const settings: JobSettings = { voice: this.voice, speed: this.speed, format: this.format };
      const title = this.title.trim() || book.title;
      const job = await createJob({
        book: { ...book, title, author: this.author.trim() },
        ticked: [...this.ticked],
        settings,
        fileHash: this.fileHash,
        fileName: this.fileName,
        now: Date.now(),
      });
      const needed = estimateAudioSeconds(job.totalWords, settings.speed) * BYTES_PER_AUDIO_SECOND * SPACE_MARGIN;
      const { enough, availableBytes } = await checkStorage(navigator, needed);
      // Too little space is worth a warning, not a refusal: the estimate is rough, and the parts made can be saved.
      this.spaceWarning = enough || availableBytes === undefined
        ? ''
        : `This book needs about ${formatBytes(needed)}, and your browser has ${formatBytes(availableBytes)} free. It may run out of space before the end.`;
      this.#open(job, book.cover?.bytes);
    } finally {
      this.#creating = false;
    }
  }

  /** Shows a job and makes its missing parts. */
  #open(job: JobRecord, cover?: Uint8Array, made = new Map<number, PartMeta>()) {
    this.#stopRunner();
    this.phase = 'making';
    this.job = job;
    this.#metas = made;
    this.done = new Set(made.keys());
    this.runnerState = 'idle';
    this.runnerMessage = '';
    this.partTotals = undefined;
    this.startError = '';
    this.announcement = '';
    this.exportError = '';
    this.playerState = 'idle';
    this.playingPart = 0;
    this.playedSeconds = 0;
    this.#mediaChapter = -1;
    if (made.size < job.parts.length) void this.#start(job, cover);
  }

  async #start(job: JobRecord, cover?: Uint8Array) {
    try {
      void this.#startVoice();
      await this.#voiceReady;
      await this.#stopping;
      if (this.job !== job) return;
      const store = (this.#store ??= this.#forgetfulStore());
      const done = await store.partMetas(job.jobId);
      if (this.job !== job) return;
      this.#metas = done;
      this.done = new Set(done.keys());
      this.#run(job, done, store, cover);
    } catch (error) {
      console.error(error);
      if (this.job === job) this.startError = MESSAGES.startFailed;
    }
  }

  #run(job: JobRecord, done: Map<number, PartMeta>, store: JobStore, cover?: Uint8Array) {
    const worker = this.#worker;
    const converter = this;
    const backend: RenderBackend = {
      get device() {
        return converter.device;
      },
      async saveJob() {
        await worker.saveJob(job, cover);
        // Where the browser keeps no files, the page keeps the job.
        if (store instanceof MemoryJobStore) await store.saveJob(job, cover);
      },
      async render(part) {
        const { meta, data } = await worker.render(job.jobId, job.settings, part);
        // Only where the browser keeps no files: the worker then hands the part over instead of saving it.
        if (data) await store.savePart(job.jobId, data, meta);
        return meta;
      },
      async switchToWasm() {
        converter.device = 'wasm';
        converter.voiceStatus = 'downloading';
        converter.downloadedMb = 0;
        try {
          await worker.load('wasm', (loaded, total) => converter.#downloaded(loaded, total));
        } finally {
          converter.voiceStatus = 'ready';
        }
      },
    };
    const runner = new JobRunner(job, done, backend, {
      isPhone: isPhone(),
      isHidden: () => document.visibilityState === 'hidden',
      onVisibilityChange(callback) {
        document.addEventListener('visibilitychange', callback);
        return () => document.removeEventListener('visibilitychange', callback);
      },
      wakeLock: 'wakeLock' in navigator ? () => navigator.wakeLock.request('screen') : undefined,
      lockJob: (jobId) => lockJob(navigator.locks, jobId),
    }, {
      onState: (state, message) => {
        if (this.#runner !== runner) return;
        this.runnerState = state;
        this.runnerMessage = message ?? '';
        if (state === 'done') {
          this.announcement = 'Your audiobook is ready.';
          void this.refreshSaved();
        }
      },
      onPartDone: (meta, totals) => {
        if (this.#runner !== runner) return;
        this.done = new Set(done.keys());
        this.partTotals = totals;
        this.announcement = `Part ${meta.index + 1} of ${job.parts.length} is made.`;
        this.#player?.partReady(meta.index);
        this.#syncPlayer();
      },
    });
    this.#runner = runner;
    runner.start().catch((error: unknown) => {
      console.error(error);
      if (this.#runner !== runner) return;
      this.runnerState = 'failed';
      this.runnerMessage = MESSAGES.startFailed;
    });
  }

  pause() {
    this.#runner?.pause();
  }

  resume() {
    const job = this.job;
    if (!job) return;
    if (this.#runner && this.runnerState !== 'locked-elsewhere') return this.#runner.resume();
    // Not started yet, or another tab had the book: start again.
    this.#stopRunner();
    this.startError = '';
    this.runnerState = 'idle';
    this.runnerMessage = '';
    void this.#start(job);
  }

  /** Back to the settings for a new job. The old one stays in Saved books. */
  startOver() {
    this.#stopRunner();
    this.#leftJob = this.job?.jobId ?? '';
    this.job = undefined;
    this.done = new Set();
    this.spaceWarning = '';
    this.phase = this.book ? 'preview' : 'choose';
    void this.refreshSaved();
  }

  #stopRunner() {
    const runner = this.#runner;
    if (!runner) return;
    this.#runner = undefined;
    const making = runner.state === 'running' || runner.state === 'pausing';
    this.#stopping = runner.stop();
    // Ends the part being made at once. The next request starts a new worker, which takes the voice from the browser's cache.
    if (making) this.#client?.terminate();
  }

  async download() {
    const job = this.job;
    const store = this.#store;
    if (!job || !store || this.exporting) return;
    this.exporting = true;
    this.exportError = '';
    try {
      const title = this.title.trim() || job.book.title;
      const author = this.author.trim();
      const { blob, fileName } = job.settings.format === 'm4b'
        ? await exportM4b(store, job, title, author)
        : await exportMp3Zip(store, job, title, author, new Date());
      saveFile(blob, fileName);
    } catch (error) {
      console.error(error);
      this.exportError = MESSAGES.exportFailed;
    } finally {
      this.exporting = false;
    }
  }

  // Listening while it is made

  /** Gives a function that lets go of the audio element. */
  attachAudio(audio: HTMLAudioElement): () => void {
    const job = this.job;
    if (!job) return () => {};
    const player = new PartPlayer(audio, {
      total: job.parts.length,
      isReady: (index) => this.done.has(index),
      // The store at the time: it changes to memory if the worker finds it can't keep files.
      blob: (index) => partPlaybackBlob(this.#store!, job, index),
    });
    this.#player = player;
    // The player listens first, so its state is up to date when these run.
    const sync = () => this.#syncPlayer();
    const events = ['play', 'playing', 'pause', 'ended', 'error', 'emptied'] as const;
    for (const type of events) audio.addEventListener(type, sync);
    const tick = () => (this.playedSeconds = this.#secondsBefore(player.part) + audio.currentTime);
    audio.addEventListener('timeupdate', tick);
    const session = 'mediaSession' in navigator ? navigator.mediaSession : undefined;
    session?.setActionHandler('play', () => this.#isPlaying() || this.togglePlay());
    session?.setActionHandler('pause', () => this.#isPlaying() && this.togglePlay());
    return () => {
      player.pause();
      for (const type of events) audio.removeEventListener(type, sync);
      audio.removeEventListener('timeupdate', tick);
      if (this.#player !== player) return;
      this.#player = undefined;
      if (!session) return;
      session.setActionHandler('play', null);
      session.setActionHandler('pause', null);
      session.metadata = null;
      this.#mediaChapter = -1;
    };
  }

  #isPlaying() {
    const state = this.#player?.state;
    return state === 'playing' || state === 'waiting';
  }

  /** How long the parts before this one play for. */
  #secondsBefore(part: number): number {
    let samples = 0;
    for (let index = 0; index < part; index++) samples += this.#metas.get(index)?.samples ?? 0;
    return samples / SAMPLE_RATE;
  }

  togglePlay() {
    const player = this.#player;
    if (!player) return;
    if (this.#isPlaying()) player.pause();
    else void player.play().then(() => this.#syncPlayer());
    this.#syncPlayer();
  }

  #syncPlayer() {
    const player = this.#player;
    if (!player) return;
    this.playerState = player.state;
    this.playingPart = player.part;
    this.#showChapterToSystem();
  }

  /** Names the chapter playing on the lock screen and in the system's media controls. */
  #showChapterToSystem() {
    const job = this.job;
    if (!job || !('mediaSession' in navigator) || typeof MediaMetadata === 'undefined') return;
    const chapter = job.chapters.findIndex(({ firstPart, partCount }) => this.playingPart >= firstPart && this.playingPart < firstPart + partCount);
    if (chapter === this.#mediaChapter) return;
    this.#mediaChapter = chapter;
    const title = this.title.trim() || job.book.title;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: job.chapters[chapter]?.title ?? title,
      artist: this.author.trim(),
      album: title,
      artwork: this.coverUrl ? [{ src: this.coverUrl, ...(job.book.coverMimeType && { type: job.book.coverMimeType }) }] : [],
    });
  }

  // Saved books

  async refreshSaved() {
    const store = this.#store;
    if (!store) return;
    try {
      this.saved = await store.listJobs();
    } catch (error) {
      console.error(error);
    }
  }

  async continueSaved({ job }: JobSummary) {
    const store = this.#store;
    if (!store) return;
    this.savedError = '';
    try {
      const made = await store.partMetas(job.jobId);
      if (!this.book || job.fileHash !== this.fileHash) {
        const cover = job.book.coverMimeType && (await store.coverBytes(job.jobId));
        this.book = undefined;
        this.stats = [];
        this.ticked = [];
        this.fileHash = job.fileHash;
        this.#setCover(cover && job.book.coverMimeType ? blobOf(cover, job.book.coverMimeType) : undefined);
      }
      this.title = job.book.title;
      this.author = job.book.author;
      this.#open(job, undefined, made);
    } catch (error) {
      console.error(error);
      this.savedError = MESSAGES.openFailed;
      void this.refreshSaved();
    }
  }

  async deleteSaved(jobId: string) {
    const store = this.#store;
    if (!store) return;
    this.savedError = '';
    // A tab making the book holds its lock; deleting under it would leave half a job behind.
    const lock = await lockJob(navigator.locks, jobId);
    if (!lock) {
      this.savedError = MESSAGES.deleteLocked;
      return;
    }
    try {
      await store.deleteJob(jobId);
    } catch (error) {
      console.error(error);
      this.savedError = (error as Error).name === 'NoModificationAllowedError' ? MESSAGES.deleteLocked : MESSAGES.deleteFailed;
    } finally {
      await lock.release();
    }
    await this.refreshSaved();
  }
}
