<script lang="ts">
  import { onMount } from 'svelte';
  import type { AudioFormat } from '../../lib/plan/job';
  import { VOICES } from '../../lib/tts/voices';
  import BookPreview from './BookPreview.svelte';
  import Notice from './Notice.svelte';
  import Progress from './Progress.svelte';
  import SavedBooks from './SavedBooks.svelte';
  import { Converter, MESSAGES } from './state.svelte';

  // The format the page offers first.
  let { defaultFormat }: { defaultFormat: AudioFormat } = $props();

  const ACCEPT = '.epub,.pdf,application/epub+zip,application/pdf';
  // svelte-ignore state_referenced_locally
  const converter = new Converter(defaultFormat);

  onMount(() => {
    void converter.init();
    // The voices beside the headline: the one picked there is the one to start with.
    const pick = (id: string | undefined) => (converter.voice = VOICES.find((voice) => voice.id === id)?.id ?? converter.voice);
    const picked = (event: Event) => pick((event as CustomEvent<string>).detail);
    pick(document.querySelector<HTMLInputElement>('voice-demo :checked')?.value);
    document.addEventListener('voicepicked', picked);
    return () => {
      document.removeEventListener('voicepicked', picked);
      converter.dispose();
    };
  });

  let input: HTMLInputElement | undefined = $state();
  let dragging = $state(false);
  let leaving: ReturnType<typeof setTimeout> | undefined;

  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;
  const takesFiles = $derived(converter.phase === 'choose' || converter.phase === 'preview');

  /** A file can be dropped anywhere on the page. One that isn't wanted now is stopped too: the browser would open it and the work would be lost. */
  function dragOver(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    clearTimeout(leaving);
    event.dataTransfer!.dropEffect = takesFiles ? 'copy' : 'none';
    dragging = takesFiles;
  }

  function dragLeave(event: DragEvent) {
    // Null once the file has left the window. Older Safaris leave it out every time (WebKit bug 66547), so this waits for a sign that the file is still here.
    if (!event.relatedTarget) leaving = setTimeout(() => (dragging = false), 100);
  }

  function drop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragging = false;
    if (takesFiles) void converter.choose(event.dataTransfer?.files[0]);
  }

  function chosen() {
    void converter.choose(input?.files?.[0]);
    // Lets the same file be chosen again.
    if (input) input.value = '';
  }
</script>

<svelte:window ondragenter={dragOver} ondragover={dragOver} ondragleave={dragLeave} ondrop={drop} />

<div class="converter" data-format={defaultFormat}>
  <div class="stage">
    {#if converter.persistent === false}
      <Notice kind="warning">{MESSAGES.privateWindow}</Notice>
    {/if}

    {#if converter.phase === 'choose' || converter.phase === 'reading'}
      <div class="dropzone" class:dragging role="group" aria-label="Choose a book">
        <button class="btn btn-primary btn-large" type="button" onclick={() => input?.click()}>Choose a file</button>
        <p class="dz-help">EPUB or PDF. <span class="dz-drop">You can also drop it anywhere on this page.</span></p>
        <p class="dz-sample">No file to hand? <button class="btn-text" type="button" onclick={() => converter.trySample()}>Try a sample</button></p>
        <input bind:this={input} type="file" accept={ACCEPT} hidden onchange={chosen} />
        <p class="dz-status" role="status">{converter.dropStatus}</p>
      </div>
      {#if converter.readError}
        <Notice kind="alert" focus>{converter.readError}</Notice>
      {/if}
    {:else if converter.phase === 'preview'}
      <BookPreview {converter} />
    {:else}
      <Progress {converter} />
    {/if}
  </div>

  <SavedBooks {converter} />

  {#if dragging}
    <div class="drop-here" aria-hidden="true"><p>Drop it to open it</p></div>
  {/if}
</div>

<style>
  /* Its parts lie in the page's own two columns (ConverterPage.astro). */
  .converter { display: contents; }

  .converter :global {
    .stage { min-width: 0; }
    .stage:has(.book-view, .making), .saved { grid-column: 1 / -1; }

    .dz-help { margin: 14px 0 0; color: var(--ink-muted); }
    .dz-sample { margin: 2px 0 0; }
    @media (hover: none) { .dz-drop { display: none; } }
    .dz-status { margin: var(--space-3) 0 0; font-weight: 600; }
    .dz-status:empty { margin: 0; }
    .drop-here {
      position: fixed; inset: 0; z-index: 2; display: grid; place-items: center; pointer-events: none;
      background: color-mix(in srgb, var(--paper) 82%, transparent);
    }
    .drop-here::before { content: ''; position: absolute; inset: 16px; border: 3px dashed var(--primary); border-radius: var(--radius-l); }
    .drop-here p { margin: 0; padding: 20px 40px 22px; font: 600 var(--step-3)/1.2 var(--font-read); color: var(--on-primary); background: var(--primary); border-radius: var(--radius-pill); }

    .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .actions:not(:has(*)) { display: none; }
    .hint { margin: 0 0 var(--space-3); color: var(--ink-muted); font-size: var(--step--1); }
    .notice-body { flex: 1; min-width: 0; }
    .notice-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: 10px; }

    /* Fields */
    .field label { display: block; margin-bottom: 4px; font-size: var(--step--1); color: var(--ink-muted); }
    .input, .select {
      width: 100%; min-height: 44px; color: var(--ink); background-color: var(--surface);
      border: 1.5px solid var(--control); border-radius: var(--radius-m); font: 400 var(--step-0)/1.3 var(--font-ui);
    }
    .input { padding: 8px 12px; }
    .input-title { font: 600 var(--step-2)/1.25 var(--font-read); letter-spacing: -0.01em; }
    .select {
      appearance: none; padding: 8px 38px 8px 14px; border-radius: var(--radius-pill); text-overflow: ellipsis; cursor: pointer;
      background-image: linear-gradient(45deg, transparent 50%, var(--ink) 50%), linear-gradient(135deg, var(--ink) 50%, transparent 50%);
      background-position: calc(100% - 21px) 55%, calc(100% - 15px) 55%; background-size: 6px 6px; background-repeat: no-repeat;
    }

    /* The book just opened, on both pages */
    .view-top { display: flex; margin: 0 0 var(--space-4) -14px; }
    .book-head { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 20px; align-items: start; }
    .book-meta { display: grid; gap: var(--space-3); }
    .book-facts { margin: 0; color: var(--ink-muted); }
    .cover {
      display: grid; align-content: center; justify-items: center; gap: 8px; aspect-ratio: 2 / 3; padding: 10px; overflow: hidden;
      background: #1F47B8; color: #fff; border-radius: var(--radius-s); box-shadow: var(--shadow-lift);
      font-family: var(--font-read); text-align: center;
    }
    .cover b { font-size: 0.75rem; font-weight: 600; line-height: 1.25; overflow-wrap: anywhere; }
    .cover small { font-size: 0.625rem; line-height: 1.3; opacity: 0.9; }
    .cover-img { display: block; width: 100%; height: auto; border-radius: var(--radius-s); box-shadow: var(--shadow-lift); }

    fieldset.chapters { min-width: 0; margin: var(--space-6) 0 0; padding: 0; border: 0; }
    .chapters legend, .read-head h3 { margin: 0; padding: 0; font: 600 var(--step-2)/1.3 var(--font-read); letter-spacing: -0.012em; }
    .chapters .hint { margin-bottom: var(--space-2); }
    .chapter-list { max-height: 27rem; margin-inline: -12px; overflow: auto; }
    .chapter-row { display: flex; align-items: center; gap: 14px; min-height: 48px; padding: 8px 12px; border-radius: var(--radius-m); cursor: pointer; }
    .chapter-row:hover { background: var(--sunken); }
    .chapter-row:has(:focus-visible) { outline: 3px solid var(--primary); outline-offset: -3px; }
    .chapter-row input:focus-visible { outline: 0; }
    .chapter-row:not(:has(:checked)) { color: var(--ink-muted); }
    .chapter-row input {
      appearance: none; display: grid; place-items: center; flex: none; width: 20px; height: 20px; margin: 0; cursor: pointer;
      background: var(--surface); border: 1.5px solid var(--control); border-radius: 5px;
    }
    .chapter-row input:checked { background: var(--primary); border-color: var(--primary); }
    .chapter-row input:checked::before {
      content: ''; width: 5px; height: 10px; margin-top: -3px; border: solid var(--on-primary); border-width: 0 2.5px 2.5px 0; transform: rotate(45deg);
    }
    .chapter-name { flex: 1; min-width: 0; overflow-wrap: anywhere; }
    .chapter-row:has(:checked) .chapter-name { font-weight: 600; }
    .chapter-length { flex: none; color: var(--ink-muted); font-size: var(--step--1); font-variant-numeric: tabular-nums; }
    .tick-all { display: flex; gap: var(--space-1); margin: 6px 0 0 -14px; }

    .read { min-width: 0; }
    .read-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--space-4); margin-bottom: var(--space-3); }
    .switch { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; font-size: var(--step--1); cursor: pointer; }
    .switch input {
      appearance: none; position: relative; flex: none; width: 42px; height: 24px; margin: 0;
      border-radius: 12px; background: var(--control); cursor: pointer; transition: background-color 0.15s;
    }
    .switch input::before {
      content: ''; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px;
      border-radius: 50%; background: var(--surface); transition: transform 0.2s var(--ease-out);
    }
    .switch input:checked { background: var(--primary); }
    .switch input:checked::before { transform: translateX(18px); }
    .proof { font: 400 1.1875rem/1.72 var(--font-read); overflow-wrap: break-word; }
    .proof p { margin: 0 0 1em; }
    /* The lines as they stand in the PDF: one too long for the page goes on further in. */
    .proof .raw, .proof .struck { font-size: 0.9375rem; line-height: 1.7; }
    .proof .raw span { display: block; padding-left: 1.5em; text-indent: -1.5em; }
    .proof .heading { font-weight: 600; font-size: 1.375rem; line-height: 1.35; }
    .proof .hint { font: 400 var(--step-0)/1.6 var(--font-ui); }
    .proof hr { margin: 0 0 1em; border: 0; border-top: 1px dashed var(--control); }

    /* The settings and the button that starts it, in reach wherever the page is scrolled to */
    .dock {
      position: sticky; bottom: 16px; z-index: 1; display: grid; gap: 10px var(--space-5); margin-top: var(--space-6); padding: 16px 20px 14px;
      /* The second shadow is a strip of paper under the bar, so the text behind it doesn't show in the gap. */
      background: var(--surface); border-radius: var(--radius-l); box-shadow: var(--shadow-lift), 0 40px var(--paper);
    }
    .settings { display: grid; gap: var(--space-3) var(--space-4); }
    .field-top { display: flex; justify-content: space-between; gap: var(--space-3); }
    .voice-row { display: flex; flex-wrap: wrap; gap: 0 var(--space-1); align-items: center; }
    /* As wide as the longest voice. Where that leaves no room for the button, on the smallest phones, it goes under it. */
    .voice-row .select { flex: 1 1 14.75rem; min-width: 0; }
    .voice-row .btn { padding-inline: 12px; }
    .preview-note { margin: 0; color: var(--ink-muted); font-size: var(--step--1); }
    .go .btn { white-space: nowrap; }
    .go .notice { margin: 0; }
    .estimate-box { font-variant-numeric: tabular-nums; }
    .estimate-box:not(:has(*)) { display: none; }
    .estimate-box p { margin: 0; }
    .estimate { font-weight: 600; }
    .estimate-note { color: var(--ink-muted); }

    /* Making the audiobook */
    .making { padding-top: var(--space-5); }
    .making h2, .making h3 { font-family: var(--font-read); font-weight: 600; letter-spacing: -0.012em; }
    .making-head { display: flex; gap: var(--space-5); align-items: flex-end; margin-bottom: var(--space-6); }
    .cover-sm { flex: none; width: 96px; }
    .making-title { margin: 0; font-size: var(--step-4); line-height: 1.14; overflow-wrap: anywhere; }
    .making-by { margin: var(--space-2) 0 0; color: var(--ink-muted); }
    .making h3 { margin: 0 0 var(--space-3); font-size: var(--step-2); line-height: 1.3; }
    .ticks {
      display: grid; grid-template-columns: repeat(var(--parts), minmax(0, 1fr)); gap: 2px; height: 14px; margin-block: 4px 12px;
      overflow: hidden; border-radius: 7px;
    }
    .ticks.dense { gap: 0; }
    .ticks i { display: block; background: var(--tint); transition: background-color 0.4s; }
    .ticks i.done { background: var(--primary); }
    .ticks i.now { background: color-mix(in srgb, var(--primary) 45%, var(--tint)); }
    .making .status { margin: 0 0 var(--space-4); font-size: 1.125rem; font-variant-numeric: tabular-nums; }
    .making .hint:empty { display: none; }
    .ready { margin: 0 0 var(--space-4); }
    .player-bar { display: flex; align-items: center; gap: 20px; }
    .player .play { width: 72px; height: 72px; }
    .now { flex: 1; min-width: 0; }
    .now-ch { margin: 0; font: 600 var(--step-1)/1.35 var(--font-read); overflow-wrap: anywhere; }
    .now-part, .time { margin: 0; color: var(--ink-muted); }
    .time { font-variant-numeric: tabular-nums; }
    .start-over { margin: var(--space-6) 0 0; padding-top: var(--space-4); border-top: 1px solid var(--rule); color: var(--ink-muted); }

    /* Saved books */
    .saved { margin-top: var(--space-5); padding-top: var(--space-6); border-top: 1px solid var(--rule); }
    .saved h2 { margin: 0; font-size: var(--step-2); line-height: 1.3; }
    .saved-list { margin: 0; padding: 0; list-style: none; }
    .saved-row {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4);
      padding-block: 14px; border-top: 1px solid var(--rule);
    }
    .saved-info { flex: 1 1 18rem; min-width: 0; }
    .saved-title { margin: 0; font: 600 1.125rem/1.35 var(--font-read); overflow-wrap: anywhere; }
    .saved-facts { margin: 0; color: var(--ink-muted); font-size: var(--step--1); }
    .saved-actions { display: flex; gap: var(--space-2); }
  }

  @media (min-width: 760px) {
    .converter :global {
      .book-head { grid-template-columns: 112px minmax(0, 1fr); gap: var(--space-5); }
      .cover-sm { width: 120px; }
    }
  }
  @media (min-width: 900px) and (max-width: 1199px) {
    .converter :global {
      .book-head { grid-template-columns: 88px minmax(0, 1fr); gap: 20px; }
      .input-title { font-size: var(--step-1); }
    }
  }
  @media (max-width: 899px) {
    .converter :global {
      .read, .making-page + * { margin-top: var(--space-7); }
    }
  }
  @media (max-width: 759px) {
    .converter :global {
      .proof { font-size: 1.125rem; }
      .making-title { font-size: var(--step-3); }
      .making-head { align-items: center; gap: var(--space-4); }
      .cover-sm { width: 76px; }
    }
  }

  /* The bar: all in one row, then the settings above the button, then only the button, while the settings scroll with the page. */
  @media (min-width: 1100px) {
    .converter :global {
      .dock { grid-template-columns: minmax(0, 1fr) auto; align-items: end; }
      .go { display: contents; }
      .estimate-box { grid-column: 1 / -1; justify-self: end; text-align: right; }
      .go .notice { grid-column: 1 / -1; }
    }
  }
  @media (min-width: 860px) {
    .converter :global {
      /* As the longest voice, speed and format need, so none is cut short. */
      .settings { grid-template-columns: minmax(0, 3.9fr) minmax(0, 1fr) minmax(0, 3.27fr); }
      .voice-row { flex-wrap: nowrap; }
    }
  }
  @media (max-width: 859px) {
    .converter :global {
      .dock { display: contents; }
      .settings { margin-top: var(--space-6); }
      .go {
        position: sticky; bottom: 0; z-index: 1; display: grid; gap: var(--space-2); margin: var(--space-5) calc(-1 * var(--side)) 0;
        padding: 12px var(--side) max(12px, env(safe-area-inset-bottom)); background: var(--paper); box-shadow: 0 -1px 0 var(--rule);
      }
    }
  }
  @media (min-width: 600px) and (max-width: 859px) {
    .converter :global(.settings) { grid-template-columns: minmax(0, 28rem) 8rem; }
  }
  @media (min-width: 600px) and (max-width: 1099px) {
    .converter :global {
      .go { display: flex; flex-wrap: wrap; align-items: center; gap: 10px var(--space-5); }
      .go .notice { flex: 1 0 100%; }
    }
  }
  @media (min-width: 600px) {
    .converter :global {
      .go .notice-body { display: flex; align-items: center; justify-content: space-between; gap: var(--space-5); }
      .go .notice-actions { flex: none; margin: -6px 0; }
    }
  }
  @media (max-width: 479px) {
    .converter :global {
      .book-head { grid-template-columns: 72px minmax(0, 1fr); gap: var(--space-4); }
      .input-title { font-size: var(--step-1); }
    }
  }
  @media (max-height: 520px) {
    .converter :global(:is(.dock, .go)) { position: static; }
  }
  /* What has the focus stays clear of the bar. The bar's own controls count as higher up than they are, or the page would move to clear them too. */
  @media (min-height: 521px) {
    :global(html:has(.book-view)) { scroll-padding-block: 1rem 13rem; }
    :global(html:has(.go .notice)) { scroll-padding-block-end: 16rem; }
    .converter :global(.go .btn) { scroll-margin-block: 16rem -16rem; }
  }
  @media (min-height: 521px) and (min-width: 860px) {
    .converter :global(.settings :is(.select, .btn)) { scroll-margin-block: 16rem -16rem; }
  }
  @media (forced-colors: active) {
    .converter :global {
      .chapter-row input, .switch input { appearance: auto; }
      .chapter-row input::before, .switch input::before { display: none; }
    }
  }
  @media (prefers-reduced-motion: reduce) {
    .converter :global {
      .switch input, .switch input::before, .ticks i { transition: none; }
    }
  }
</style>
