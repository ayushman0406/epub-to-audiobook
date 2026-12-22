<script lang="ts">
  import { speedName } from '../../lib/converter/wording';
  import { SPEEDS, VOICES } from '../../lib/tts/voices';
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();
</script>

<div class="settings">
  <div class="field">
    <div class="field-top">
      <label for="voice">Voice</label>
      <p class="preview-note" aria-live="polite">{converter.previewing ? 'Reading a little of your book…' : converter.previewError}</p>
    </div>
    <div class="voice-row">
      <select id="voice" class="select" bind:value={converter.voice}>
        {#each VOICES as { id, name, accent, gender } (id)}
          <option value={id}>{name}, {accent} {gender}</option>
        {/each}
      </select>
      <button class="btn btn-quiet" type="button" onclick={() => converter.hearIt()}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13a1 1 0 0 0 1.5.86l10.5-6.5a1 1 0 0 0 0-1.72L9.5 4.64A1 1 0 0 0 8 5.5z" /></svg>
        Hear it
      </button>
    </div>
  </div>
  <div class="field">
    <label for="speed">Speed</label>
    <select id="speed" class="select" bind:value={converter.speed}>
      {#each SPEEDS as speed (speed)}
        <option value={speed}>{speedName(speed)}</option>
      {/each}
    </select>
  </div>
  <div class="field">
    <label for="format">Format</label>
    <select id="format" class="select" bind:value={converter.format}>
      <option value="m4b">M4B, one file with chapters</option>
      <option value="mp3">MP3s in a ZIP, one per chapter</option>
    </select>
  </div>
</div>
