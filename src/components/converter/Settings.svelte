<script lang="ts">
  import { speedName } from '../../lib/converter/wording';
  import { SPEEDS, VOICES } from '../../lib/tts/voices';
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();
</script>

<div class="settings">
  <div class="field">
    <label for="voice">Voice</label>
    <div class="voice-row">
      <select id="voice" class="select" bind:value={converter.voice}>
        {#each VOICES as { id, name, accent, gender } (id)}
          <option value={id}>{name}, {accent} {gender}</option>
        {/each}
      </select>
      <button class="btn btn-quiet" type="button" onclick={() => converter.hearIt()}><span aria-hidden="true">▶</span> Hear it</button>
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
<p class="hint preview-note" aria-live="polite">
  {#if converter.previewing}Reading a little of your book…{:else}{converter.previewError}{/if}
</p>
