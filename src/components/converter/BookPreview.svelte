<script lang="ts">
  import { onMount } from 'svelte';
  import type { DropReason, PreviewLine } from '../../lib/book/types';
  import { openingLines } from '../../lib/converter/text';
  import { about, DROP_LABELS } from '../../lib/converter/wording';
  import { PAUSE } from '../../lib/speech/pauses';
  import ChapterList from './ChapterList.svelte';
  import Estimate from './Estimate.svelte';
  import Notice from './Notice.svelte';
  import Settings from './Settings.svelte';
  import { type Converter, MESSAGES } from './state.svelte';

  let { converter }: { converter: Converter } = $props();

  let heading: HTMLElement | undefined = $state();
  onMount(() => heading?.focus());

  const READ_CHARS = 600;
  const pdfPreview = $derived(converter.book?.pdfPreview ?? []);
  const length = $derived(converter.tickedCount === 0 ? 'nothing ticked' : `${about(converter.audioSeconds)} of audio`);
  const opening = $derived.by(() => {
    const blocks = converter.stats[converter.ticked.findIndex(Boolean)]?.blocks ?? [];
    return openingLines(blocks, READ_CHARS).map((text, i) => ({ text, heading: blocks[i]?.pauseAfter === PAUSE.afterHeading }));
  });

  /** The page's lines as it prints them: the kept ones in runs, each line left out on its own. */
  function runs(lines: PreviewLine[]): { lines: string[]; dropped?: DropReason }[] {
    const shown: { lines: string[]; dropped?: DropReason }[] = [];
    for (const { text, dropped } of lines) {
      const last = shown.at(-1);
      if (!dropped && last && !last.dropped) last.lines.push(text);
      else shown.push({ lines: [text], dropped });
    }
    return shown;
  }
</script>

<div class="book-view">
  <div class="view-top">
    <h2 class="visually-hidden" tabindex="-1" bind:this={heading}>Your book</h2>
    <button class="btn btn-quiet" type="button" onclick={() => converter.chooseAnother()}>Choose another file</button>
  </div>

  {#each converter.warnings as warning (warning)}
    <Notice kind="warning">{warning}</Notice>
  {/each}
  {#if converter.resumeOffer}
    {@const offer = converter.resumeOffer}
    {@const finished = offer.doneParts === offer.job.parts.length}
    <Notice>
      {finished ? MESSAGES.madeBefore : MESSAGES.resumeOffer}
      {#snippet actions()}
        <button class="btn btn-secondary" type="button" onclick={() => converter.continueSaved(offer)}>{finished ? 'Open' : 'Continue'}</button>
      {/snippet}
    </Notice>
  {/if}

  <div class="spread">
    <div class="book-page">
      <div class="book-head">
        {#if converter.coverUrl}
          <img class="cover-img" src={converter.coverUrl} alt="" />
        {:else}
          <div class="cover" aria-hidden="true"><b>{converter.title}</b>{#if converter.author}<small>{converter.author}</small>{/if}</div>
        {/if}
        <div class="book-meta">
          <div class="field">
            <label for="book-title">Title</label>
            <input id="book-title" class="input input-title" bind:value={converter.title} />
          </div>
          <div class="field">
            <label for="book-author">Author</label>
            <input id="book-author" class="input" bind:value={converter.author} />
          </div>
          <p class="book-facts">{converter.pages} {converter.pages === 1 ? 'page' : 'pages'} · {length}</p>
        </div>
      </div>
      <ChapterList {converter} />
    </div>

    <section class="read" aria-labelledby="read-heading">
      <div class="read-head">
        <h3 id="read-heading">What will be read</h3>
        {#if pdfPreview.length > 0}
          <label class="switch"><input type="checkbox" role="switch" bind:checked={converter.showDropped} /> Show what was left out</label>
        {/if}
      </div>
      <div class="proof">
        {#if converter.showDropped && pdfPreview.length > 0}
          {#each pdfPreview as page, number (number)}
            {#if number > 0}<hr />{/if}
            {#each runs(page) as run, i (i)}
              {#if run.dropped}
                <p class="struck"><s>{run.lines[0]}</s><span class="mark-label">{DROP_LABELS[run.dropped]}<span class="visually-hidden">, left out</span></span></p>
              {:else}
                <p class="raw">{#each run.lines as text, j (j)}<span>{text}</span>{' '}{/each}</p>
              {/if}
            {/each}
          {/each}
        {:else if opening.length > 0}
          {#each opening as line, i (i)}
            <p class:heading={line.heading}>{line.text}</p>
          {/each}
        {:else}
          <p class="hint">Tick a chapter to see what will be read.</p>
        {/if}
      </div>
    </section>
  </div>

  <div class="dock">
    <Settings {converter} />
    <div class="go">
      <button class="btn btn-primary btn-large" type="button" disabled={converter.tickedCount === 0} onclick={() => converter.make()}>Make audiobook</button>
      <Estimate {converter} />
      {#if converter.voiceError}
        <Notice kind="alert">
          {converter.voiceError}
          {#snippet actions()}
            <button class="btn btn-secondary" type="button" onclick={() => converter.retryVoice()}>Retry</button>
          {/snippet}
        </Notice>
      {/if}
    </div>
  </div>
</div>
