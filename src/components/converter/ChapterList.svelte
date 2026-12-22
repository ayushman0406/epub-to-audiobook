<script lang="ts">
  import { shortLength } from '../../lib/converter/wording';
  import { estimateAudioSeconds } from '../../lib/plan/estimate';
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();

  const tickAll = (ticked: boolean) => (converter.ticked = converter.ticked.map(() => ticked));
</script>

<fieldset class="chapters">
  <legend>Chapters</legend>
  <p class="hint">Front and back matter start unticked.</p>
  <div class="chapter-list">
    {#each converter.book?.chapters ?? [] as chapter, i (i)}
      <label class="chapter-row">
        <input type="checkbox" bind:checked={converter.ticked[i]} />
        <span class="chapter-name">{chapter.title}</span>
        <span class="chapter-length">{shortLength(estimateAudioSeconds(converter.stats[i]?.words ?? 0, converter.speed))}</span>
      </label>
    {/each}
  </div>
  <div class="tick-all">
    <button class="btn btn-quiet" type="button" onclick={() => tickAll(true)}>Tick all</button>
    <button class="btn btn-quiet" type="button" onclick={() => tickAll(false)}>Untick all</button>
  </div>
</fieldset>
