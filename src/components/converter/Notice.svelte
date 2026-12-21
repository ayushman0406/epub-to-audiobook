<script lang="ts">
  import { onMount, type Snippet } from 'svelte';

  let { kind = 'info', focus = false, children, actions }: {
    kind?: 'info' | 'warning' | 'alert';
    /** Moves the keyboard focus here when it appears, as after a file that can't be read. */
    focus?: boolean;
    children: Snippet;
    actions?: Snippet;
  } = $props();

  let element: HTMLElement | undefined = $state();

  onMount(() => {
    if (focus) element?.focus();
  });
</script>

<div bind:this={element} class="notice" class:notice-warning={kind === 'warning'} class:notice-alert={kind === 'alert'}
  role={kind === 'alert' ? 'alert' : undefined} tabindex={focus ? -1 : undefined}>
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    {#if kind === 'warning'}
      <path d="M10.3 3.9 2.4 17.6A2 2 0 0 0 4.1 20.6h15.8a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z" /><path d="M12 9.5v4" /><path d="M12 17h.01" />
    {:else if kind === 'alert'}
      <circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5" /><path d="M12 16.5h.01" />
    {:else}
      <circle cx="12" cy="12" r="9" /><path d="M12 11v5" /><path d="M12 8h.01" />
    {/if}
  </svg>
  <div class="notice-body">
    <p>{@render children()}</p>
    {#if actions}
      <div class="notice-actions">{@render actions()}</div>
    {/if}
  </div>
</div>
