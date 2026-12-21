<script lang="ts">
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();

  const tickAll = (ticked: boolean) => (converter.ticked = converter.ticked.map(() => ticked));
</script>

<fieldset class="chapters">
  <legend>Chapters</legend>
  <p class="hint">Front and back matter start unticked.</p>
  <div class="chapter-list">
    {#each converter.book?.chapters ?? [] as chapter, i (i)}
      <label class="chapter-row" class:matter={chapter.matter}>
        <input type="checkbox" bind:checked={converter.ticked[i]} />
        {chapter.title}
      </label>
    {/each}
  </div>
  <div class="tick-all">
    <button class="btn btn-quiet" type="button" onclick={() => tickAll(true)}>Tick all</button>
    <button class="btn btn-quiet" type="button" onclick={() => tickAll(false)}>Untick all</button>
  </div>
</fieldset>
