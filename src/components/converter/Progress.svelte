<script lang="ts">
  import { onMount } from 'svelte';
  import { makingStatus, settingsLine } from '../../lib/converter/wording';
  import ListenNow from './ListenNow.svelte';
  import Notice from './Notice.svelte';
  import { type Converter, MESSAGES } from './state.svelte';

  let { converter }: { converter: Converter } = $props();

  let heading: HTMLElement | undefined = $state();
  onMount(() => heading?.focus());

  const job = $derived(converter.job!);
  const total = $derived(job.parts.length);
  const made = $derived(converter.done.size);
  const state = $derived(converter.runnerState);
  const title = $derived(converter.title.trim() || job.book.title);
  const author = $derived(converter.author.trim());
  const current = $derived(job.parts.find(({ index }) => !converter.done.has(index))?.index);
  const status = $derived.by(() => {
    switch (state) {
      case 'running':
        return makingStatus(made, total, converter.secondsLeft);
      case 'pausing':
        return 'Pausing once this part is made…';
      case 'waiting-visible':
        return 'Paused while this tab is hidden. It goes on when you come back.';
      case 'idle':
        if (converter.voiceStatus === 'downloading') return converter.downloadText;
        return converter.voiceStatus === 'testing' ? 'Timing your computer…' : 'Getting ready…';
      default:
        return `${made} of ${total} parts made.`;
    }
  });
  const canSavePart = $derived(made > 0 && (state === 'paused' || state === 'failed' || state === 'storage-full'));
</script>

<div class="making">
  <div class="spread">
    <div class="making-page">
      <div class="making-head">
        {#if converter.coverUrl}
          <img class="cover-img cover-sm" src={converter.coverUrl} alt="" />
        {:else}
          <div class="cover cover-sm" aria-hidden="true"><b>{title}</b></div>
        {/if}
        <div>
          <h2 class="making-title" tabindex="-1" bind:this={heading}>{title}</h2>
          <p class="making-by">{author ? `${author}. ` : ''}{settingsLine(job.settings)}</p>
        </div>
      </div>

      {#if converter.isDone}
        <h3>Your audiobook is ready</h3>
        <div class="actions">
          <button class="btn btn-primary btn-large" type="button" disabled={converter.exporting} onclick={() => converter.download()}>
            {job.settings.format === 'm4b' ? 'Download M4B' : 'Download MP3s (ZIP)'}
          </button>
        </div>
        <p class="hint" aria-live="polite">{converter.exporting ? 'Putting the file together…' : ''}</p>
      {:else}
        <h3>Making your audiobook</h3>
        <progress class="visually-hidden" aria-label="Parts made" max={total} value={made}>{made} of {total} parts made</progress>
        <div class="ticks" class:dense={total > 90} style:--parts={total} aria-hidden="true">
          {#each job.parts as part (part.index)}
            <i class:done={converter.done.has(part.index)} class:now={part.index === current && state === 'running'}></i>
          {/each}
        </div>
        <p class="status">{status}</p>

        {#if converter.voiceError}
          <Notice kind="alert">
            {converter.voiceError}
            {#snippet actions()}
              <button class="btn btn-secondary" type="button" onclick={() => converter.retryVoice()}>Retry</button>
            {/snippet}
          </Notice>
        {/if}
        {#if converter.startError}
          <Notice kind="alert">{converter.startError}</Notice>
        {/if}
        {#if state === 'failed' || state === 'storage-full'}
          <Notice kind="alert">{converter.runnerMessage}</Notice>
        {:else if state === 'locked-elsewhere'}
          <Notice kind="warning">{converter.runnerMessage}</Notice>
        {/if}
        {#if converter.spaceWarning}
          <Notice kind="warning">{converter.spaceWarning}</Notice>
        {/if}

        <div class="actions">
          {#if state === 'running'}
            <button class="btn btn-secondary" type="button" onclick={() => converter.pause()}>Pause</button>
          {:else if state === 'pausing' || state === 'paused' || state === 'storage-full'}
            <button class="btn btn-primary" type="button" onclick={() => converter.resume()}>Continue</button>
          {:else if state === 'failed' || state === 'locked-elsewhere' || converter.startError}
            <button class="btn btn-primary" type="button" onclick={() => converter.resume()}>Try again</button>
          {/if}
          {#if canSavePart}
            <button class="btn btn-secondary" type="button" disabled={converter.exporting} onclick={() => converter.download()}>Download what's made so far</button>
          {/if}
        </div>
        <Notice>{MESSAGES.keepOpen}</Notice>
      {/if}

      {#if converter.exportError}
        <Notice kind="alert">{converter.exportError}</Notice>
      {/if}
      <p class="visually-hidden" aria-live="polite">{converter.announcement}</p>
    </div>

    <ListenNow {converter} />
  </div>

  <p class="start-over">
    <button class="btn-text" type="button" onclick={() => converter.startOver()}>Start over</button>
    to change the chapters or the settings. This one stays in Saved books.
  </p>
</div>
