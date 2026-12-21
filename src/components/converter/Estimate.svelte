<script lang="ts">
  import { onThisComputer, SLOW_WARNING } from '../../lib/converter/wording';
  import { SLOW_WARNING_HOURS } from '../../lib/plan/estimate';
  import type { Converter } from './state.svelte';

  let { converter }: { converter: Converter } = $props();
</script>

<div class="estimate-box">
  {#if converter.voiceStatus === 'idle' || converter.voiceStatus === 'downloading'}
    <p class="estimate-note">{converter.downloadText}</p>
  {:else if converter.voiceStatus === 'testing'}
    <p class="estimate-note">Timing your computer…</p>
  {:else if converter.voiceStatus === 'ready' && converter.wallSeconds !== undefined}
    <p class="estimate">{onThisComputer(converter.wallSeconds)}</p>
    {#if converter.wallSeconds > SLOW_WARNING_HOURS * 3_600}
      <p class="hint">{SLOW_WARNING}</p>
    {/if}
  {/if}
</div>
