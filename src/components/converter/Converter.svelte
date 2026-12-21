<script lang="ts">
  import { onMount } from 'svelte';
  import type { AudioFormat } from '../../lib/plan/job';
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
    return () => converter.dispose();
  });

  let input: HTMLInputElement | undefined = $state();
  let zone: HTMLElement | undefined = $state();
  let dragging = $state(false);

  const hasFiles = (event: DragEvent) => event.dataTransfer?.types.includes('Files') ?? false;

  function dragOver(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    event.dataTransfer!.dropEffect = 'copy';
    dragging = true;
  }

  function dragLeave(event: DragEvent) {
    if (!zone?.contains(event.relatedTarget as Node | null)) dragging = false;
  }

  function drop(event: DragEvent) {
    if (!hasFiles(event)) return;
    event.preventDefault();
    dragging = false;
    void converter.choose(event.dataTransfer?.files[0]);
  }

  function chosen() {
    void converter.choose(input?.files?.[0]);
    // Lets the same file be chosen again.
    if (input) input.value = '';
  }
</script>

<div class="converter" data-format={defaultFormat}>
  {#if converter.persistent === false}
    <Notice kind="warning">{MESSAGES.privateWindow}</Notice>
  {/if}

  {#if converter.phase === 'choose' || converter.phase === 'reading'}
    <div class="dropzone" class:dragging role="group" aria-label="Choose a book" bind:this={zone}
      ondragenter={dragOver} ondragover={dragOver} ondragleave={dragLeave} ondrop={drop}>
      <svg class="dz-icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" />
      </svg>
      <div>
        <p class="dz-title">Drop an EPUB or PDF here</p>
        <p class="dz-help">Or choose one. It's read right here in your browser and never uploaded.</p>
        <div class="actions">
          <button class="btn btn-primary" type="button" onclick={() => input?.click()}>Choose a file</button>
          <button class="btn btn-secondary" type="button" onclick={() => converter.trySample()}>Try a sample</button>
        </div>
        <input bind:this={input} type="file" accept={ACCEPT} hidden onchange={chosen} />
        <p class="dz-status" role="status">{converter.dropStatus}</p>
      </div>
    </div>
    {#if converter.readError}
      <Notice kind="alert" focus>{converter.readError}</Notice>
    {/if}
  {:else if converter.phase === 'preview'}
    <BookPreview {converter} />
  {:else}
    <Progress {converter} />
  {/if}

  <SavedBooks {converter} />
</div>

<style>
  .converter { padding-block: 0 var(--space-6); }

  /* The pieces inside, from the design mockup. */
  .converter :global {
    .dropzone {
      display: flex; gap: 20px; align-items: flex-start;
      padding: 40px; background: var(--surface); border: 2px dashed var(--control); border-radius: var(--radius-l);
    }
    .dropzone.dragging { border-style: solid; border-color: var(--primary); background: var(--tint); }
    .dz-icon { flex: none; color: var(--primary); }
    .dz-title { margin: 0 0 var(--space-1); font: 600 var(--step-1)/1.4 var(--font-ui); }
    .dz-help { margin: 0 0 20px; color: var(--ink-muted); }
    .dz-status { margin: var(--space-3) 0 0; }
    .dz-status:empty { margin: 0; }

    .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
    .hint { margin: 0 0 var(--space-3); color: var(--ink-muted); font-size: var(--step--1); }
    .notice-body { flex: 1; min-width: 0; }
    .notice-actions { display: flex; flex-wrap: wrap; gap: var(--space-3); margin-top: 10px; }

    /* The preview */
    .view-top { display: flex; justify-content: flex-end; margin-bottom: var(--space-2); }
    .field label { display: block; margin-bottom: 6px; font-size: var(--step--1); font-weight: 600; }
    .input, .select {
      width: 100%; min-height: 44px; padding: 8px 12px;
      background-color: var(--surface); color: var(--ink); border: 1.5px solid var(--control); border-radius: var(--radius-m);
      font: 400 var(--step-0)/1.3 var(--font-ui);
    }
    .input-title { font: 700 var(--step-2)/1.25 var(--font-read); }
    .select {
      appearance: none; padding-right: 40px;
      background-image: linear-gradient(45deg, transparent 50%, var(--ink) 50%), linear-gradient(135deg, var(--ink) 50%, transparent 50%);
      background-position: calc(100% - 20px) 55%, calc(100% - 14px) 55%; background-size: 6px 6px; background-repeat: no-repeat;
    }
    .book-head { display: grid; grid-template-columns: 96px minmax(0, 1fr); gap: 20px; align-items: start; }
    .book-meta { display: grid; gap: var(--space-3); max-width: 36rem; }
    .book-facts { margin: 2px 0 0; color: var(--ink-muted); }
    .cover {
      display: grid; align-content: center; justify-items: center; gap: 6px; aspect-ratio: 2 / 3; padding: var(--space-2);
      background: #FFFFFF; color: #1C2127; border: 1px solid var(--rule); border-radius: var(--radius-s); box-shadow: var(--shadow-page);
      font-family: var(--font-read); text-align: center; overflow: hidden;
    }
    .cover b { font-size: 0.6875rem; line-height: 1.2; letter-spacing: 0.04em; overflow-wrap: anywhere; }
    .cover small { font-size: 0.5rem; line-height: 1.3; }
    .cover-img {
      display: block; width: 100%; height: auto;
      border: 1px solid var(--rule); border-radius: var(--radius-s); box-shadow: var(--shadow-page);
    }
    .cover-sm { flex: none; width: 52px; padding: var(--space-1); }
    .cover-sm b { font-size: 0.375rem; }
    .book-body { display: grid; gap: var(--space-6); margin-top: 28px; padding-top: 28px; border-top: 1px solid var(--rule); }
    fieldset.chapters { min-width: 0; margin: 0; padding: 0; border: 0; }
    .chapters legend, .read-head h3 { margin: 0 0 var(--space-1); padding: 0; font: 700 var(--step-2)/1.3 var(--font-read); }
    .chapter-list { max-height: 22rem; overflow: auto; background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-m); }
    .chapter-row {
      display: flex; align-items: center; gap: var(--space-3); min-height: 44px; padding: 6px 14px;
      border-bottom: 1px solid var(--rule); cursor: pointer;
    }
    .chapter-row:last-child { border-bottom: 0; }
    .chapter-row:hover { background: var(--sunken); }
    .chapter-row input { flex: none; width: 20px; height: 20px; margin: 0; accent-color: var(--primary); }
    .chapter-row.matter { color: var(--ink-muted); }
    .tick-all { display: flex; gap: var(--space-1); margin-top: 6px; }
    .read-head { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 0 var(--space-4); margin-bottom: var(--space-2); }
    .switch { display: inline-flex; align-items: center; gap: 10px; min-height: 44px; font-size: var(--step--1); font-weight: 600; cursor: pointer; }
    .switch input {
      appearance: none; position: relative; flex: none; width: 40px; height: 24px; margin: 0;
      border-radius: 12px; background: var(--control); cursor: pointer; transition: background-color 0.15s;
    }
    .switch input::before {
      content: ""; position: absolute; top: 3px; left: 3px; width: 18px; height: 18px;
      border-radius: 50%; background: var(--surface); transition: transform 0.15s;
    }
    .switch input:checked { background: var(--primary); }
    .switch input:checked::before { transform: translateX(16px); }
    .proof {
      padding: var(--space-5) 28px 10px; background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-l);
      box-shadow: var(--shadow-page); font: 400 var(--step-0)/1.65 var(--font-read); overflow-wrap: break-word;
    }
    .proof p { margin: 0 0 14px; }
    .proof .heading { font-weight: 700; }
    .proof .hint { font-family: var(--font-ui); }
    .proof hr { margin: 0 0 14px; border: 0; border-top: 1px dashed var(--rule); }
    .settings { display: grid; gap: var(--space-4) var(--space-5); margin-top: 28px; padding-top: 28px; border-top: 1px solid var(--rule); }
    .voice-row { display: flex; gap: var(--space-2); align-items: center; }
    .voice-row .select { flex: 1; min-width: 0; }
    .preview-note { min-height: 1.5em; margin: var(--space-2) 0 0; }
    .go { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-4) var(--space-5); margin-top: 20px; }
    .estimate-box p:last-child { margin-bottom: 0; }
    .estimate { margin: 0; font-size: var(--step-1); }
    .estimate + .hint { margin-top: var(--space-1); }
    .estimate-note { margin: 0; color: var(--ink-muted); }

    /* Making the audiobook */
    .making-head { display: flex; gap: var(--space-4); align-items: center; margin-bottom: 28px; }
    .making-head .cover-img { width: 52px; }
    .making-title { margin: 0; font: 700 var(--step-3)/1.2 var(--font-read); }
    .making-by { margin: 2px 0 0; color: var(--ink-muted); }
    .making h3 { margin: 0 0 var(--space-1); font: 700 var(--step-2)/1.3 var(--font-read); }
    .ticks { display: grid; grid-template-columns: repeat(var(--parts), minmax(0, 1fr)); gap: 1px; height: 12px; margin-block: 14px 10px; }
    .ticks.dense { gap: 0; }
    .ticks i { display: block; background: var(--sunken); }
    .ticks i:first-child { border-radius: var(--radius-s) 0 0 var(--radius-s); }
    .ticks i:last-child { border-radius: 0 var(--radius-s) var(--radius-s) 0; }
    .ticks i.done { background: var(--primary); }
    .ticks i.now { background: var(--primary); opacity: 0.4; }
    .making .status { margin: 0 0 var(--space-4); font-size: var(--step-1); }
    .making .actions { margin-top: var(--space-4); }
    .making .hint:empty { display: none; }
    .player { margin-top: var(--space-6); }
    .player h3 { margin-bottom: var(--space-3); }
    .player-bar {
      display: flex; align-items: center; gap: var(--space-4); padding: 14px 18px;
      background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-l); box-shadow: var(--shadow-page);
    }
    .play {
      display: grid; place-items: center; flex: none; width: 48px; height: 48px;
      border: 0; border-radius: 50%; background: var(--primary); color: var(--on-primary); cursor: pointer;
    }
    .play:disabled { opacity: 0.45; cursor: not-allowed; }
    .now { flex: 1; min-width: 0; }
    .now-ch { margin: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font: 700 var(--step-0)/1.35 var(--font-read); }
    .now-part { margin: 0; color: var(--ink-muted); font-size: var(--step--1); }
    .time { margin: 0; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
    .start-over { display: flex; flex-wrap: wrap; align-items: center; gap: 0 var(--space-1); margin: var(--space-5) 0 0; color: var(--ink-muted); font-size: var(--step--1); }
    .start-over .btn { padding-inline: 0; }

    /* Saved books */
    .saved { margin-top: var(--space-7); padding-top: 28px; border-top: 1px solid var(--rule); }
    .saved h2 { margin: 0 0 var(--space-1); font: 700 var(--step-2)/1.3 var(--font-read); }
    .saved-list { margin: 0; padding: 0; list-style: none; background: var(--surface); border: 1px solid var(--rule); border-radius: var(--radius-m); }
    .saved-row {
      display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--space-2) var(--space-4);
      padding: var(--space-3) 14px; border-bottom: 1px solid var(--rule);
    }
    .saved-row:last-child { border-bottom: 0; }
    .saved-info { min-width: 0; }
    .saved-title { margin: 0; font: 700 var(--step-0)/1.35 var(--font-read); overflow-wrap: anywhere; }
    .saved-facts { margin: 0; color: var(--ink-muted); font-size: var(--step--1); }
    .saved-actions { display: flex; gap: var(--space-2); }
  }

  @media (min-width: 760px) {
    .converter :global {
      .book-head { grid-template-columns: 112px minmax(0, 1fr); gap: var(--space-5); }
      .book-body { grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); }
      .settings { grid-template-columns: minmax(0, 2fr) minmax(0, 1fr) minmax(0, 1.5fr); align-items: end; }
    }
  }

  @media (max-width: 479px) {
    .converter :global {
      .dropzone { flex-direction: column; gap: var(--space-3); padding: var(--space-5); }
      .book-head { grid-template-columns: 72px minmax(0, 1fr); gap: var(--space-4); }
      .input-title { font-size: var(--step-1); }
      .proof { padding-inline: var(--space-4); }
      .player-bar { padding-inline: var(--space-3); gap: var(--space-3); }
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .converter :global {
      .switch input, .switch input::before { transition: none; }
    }
  }
</style>
