<script lang="ts">
  import type { AudioFormat } from '../../lib/plan/job';

  // The format the page offers first. The converter that reads the book comes in the next step of the build.
  let { defaultFormat }: { defaultFormat: AudioFormat } = $props();

  const ACCEPT = '.epub,.pdf,application/epub+zip,application/pdf';
  const SAMPLE = { url: '/sample/five-fables.pdf', name: 'five-fables.pdf' };

  let input: HTMLInputElement | undefined = $state();
  let zone: HTMLElement | undefined = $state();
  let dragging = $state(false);
  let file: File | undefined = $state();
  let status = $state('');

  function take(picked: File | undefined) {
    if (!picked) return;
    file = picked;
    status = `Chosen: ${picked.name}`;
  }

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
    take(event.dataTransfer?.files[0]);
  }

  function chosen() {
    take(input?.files?.[0]);
    // Lets the same file be chosen again.
    if (input) input.value = '';
  }

  async function trySample() {
    try {
      const response = await fetch(SAMPLE.url);
      if (!response.ok) throw new Error(`${response.status}`);
      take(new File([await response.blob()], SAMPLE.name, { type: 'application/pdf' }));
    } catch {
      status = "The sample didn’t load. Check your connection and try again.";
    }
  }
</script>

<div class="converter" data-format={defaultFormat}>
  <div class="dropzone" class:dragging role="group" aria-label="Choose a book" bind:this={zone}
    ondragenter={dragOver} ondragover={dragOver} ondragleave={dragLeave} ondrop={drop}>
    <svg class="icon" width="40" height="40" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z" /><path d="M14 3v5h5" /><path d="M9 13h6M9 17h4" />
    </svg>
    <div>
      <p class="title">Drop an EPUB or PDF here</p>
      <p class="help">Or choose one. It’s read right here in your browser and never uploaded.</p>
      <div class="actions">
        <button class="btn btn-primary" type="button" onclick={() => input?.click()}>Choose a file</button>
        <button class="btn btn-secondary" type="button" onclick={trySample}>Try a sample</button>
      </div>
      <input bind:this={input} type="file" accept={ACCEPT} hidden onchange={chosen} />
      <p class="status" role="status">{status}</p>
    </div>
  </div>
</div>

<style>
  .dropzone {
    display: flex; gap: 20px; align-items: flex-start;
    padding: 40px; background: var(--surface); border: 2px dashed var(--control); border-radius: var(--radius-l);
  }
  .dropzone.dragging { border-style: solid; border-color: var(--primary); background: var(--tint); }
  .icon { flex: none; color: var(--primary); }
  .title { margin: 0 0 var(--space-1); font: 600 var(--step-1)/1.4 var(--font-ui); }
  .help { margin: 0 0 20px; color: var(--ink-muted); }
  .actions { display: flex; flex-wrap: wrap; gap: var(--space-3); }
  .status { margin: var(--space-3) 0 0; }
  .status:empty { display: none; }

  @media (max-width: 479px) {
    .dropzone { flex-direction: column; gap: var(--space-3); padding: var(--space-5); }
  }
</style>
