<script lang="ts">
  import type { JobSummary } from '../../lib/store/job-store';
  import { formatBytes, settingsLine } from '../../lib/converter/wording';
  import Notice from './Notice.svelte';
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();

  const finished = ({ job, doneParts }: JobSummary) => doneParts === job.parts.length;

  function remove({ job }: JobSummary) {
    if (confirm(`Delete "${job.book.title}" and its audio from this browser? This can't be undone.`)) void converter.deleteSaved(job.jobId);
  }
</script>

{#if converter.otherSaved.length > 0}
  <section class="saved" aria-labelledby="saved-heading">
    <h2 id="saved-heading">Saved books</h2>
    <p class="hint">Kept in this browser until you delete them.</p>
    <ul class="saved-list">
      {#each converter.otherSaved as summary (summary.job.jobId)}
        <li class="saved-row">
          <div class="saved-info">
            <p class="saved-title">{summary.job.book.title}</p>
            <p class="saved-facts">
              {finished(summary) ? 'Finished' : `${summary.doneParts} of ${summary.job.parts.length} parts made`} ·
              {formatBytes(summary.bytes)} · {settingsLine(summary.job.settings)}
            </p>
          </div>
          <div class="saved-actions">
            <button class="btn btn-secondary" type="button" onclick={() => converter.continueSaved(summary)}>
              {finished(summary) ? 'Open' : 'Continue'}<span class="visually-hidden">{` ${summary.job.book.title}`}</span>
            </button>
            <button class="btn btn-quiet" type="button" onclick={() => remove(summary)}>
              Delete<span class="visually-hidden">{` ${summary.job.book.title}`}</span>
            </button>
          </div>
        </li>
      {/each}
    </ul>
    {#if converter.savedError}
      <Notice kind="alert">{converter.savedError}</Notice>
    {/if}
  </section>
{/if}
