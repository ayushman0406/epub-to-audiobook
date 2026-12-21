<script lang="ts">
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();

  let audio: HTMLAudioElement | undefined = $state();
  $effect(() => (audio ? converter.attachAudio(audio) : undefined));

  const job = $derived(converter.job!);
  const ready = $derived(converter.done.has(0));
  const playing = $derived(converter.playerState === 'playing' || converter.playerState === 'waiting');
  // Not "Pause": the button that pauses the making has that name.
  const label = $derived(playing ? 'Pause listening' : converter.playerState === 'idle' ? 'Listen now' : 'Play');
  const chapter = $derived(job.chapters.find(({ firstPart, partCount }) => converter.playingPart >= firstPart && converter.playingPart < firstPart + partCount));
  const readyLine = $derived(converter.readyRun === job.parts.length ? 'All parts are ready.' : converter.readyRun === 1 ? 'Part 1 is ready.' : `Parts 1 to ${converter.readyRun} are ready.`);
  const partLine = $derived.by(() => {
    if (!ready) return 'You can listen once the first part is made.';
    if (converter.playerState === 'waiting') return `Waiting for part ${converter.playingPart + 1} to be made.`;
    return converter.playerState === 'idle' ? readyLine : `Part ${converter.playingPart + 1}. ${readyLine}`;
  });
  /** "4:12", or "1:04:12" past an hour. */
  function clock(seconds: number): string {
    const [hours, minutes, rest] = [Math.floor(seconds / 3_600), Math.floor((seconds % 3_600) / 60), Math.floor(seconds % 60)];
    const pad = (value: number) => String(value).padStart(2, '0');
    return hours > 0 ? `${hours}:${pad(minutes)}:${pad(rest)}` : `${minutes}:${pad(rest)}`;
  }
</script>

<section class="player" aria-labelledby="listen-heading">
  <h3 id="listen-heading">Listen now</h3>
  <div class="player-bar">
    <button class="play" type="button" aria-label={label} disabled={!ready} onclick={() => converter.togglePlay()}>
      {#if playing}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
      {:else}
        <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>
      {/if}
    </button>
    <div class="now">
      <p class="now-ch">{chapter?.title ?? converter.title}</p>
      <p class="now-part">{partLine}</p>
    </div>
    <p class="time">{clock(converter.playedSeconds)}</p>
  </div>
  <audio bind:this={audio} preload="none"></audio>
</section>
