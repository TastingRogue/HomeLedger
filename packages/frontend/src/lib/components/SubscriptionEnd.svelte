<script lang="ts">
  import { t } from '#lib/i18n/index.ts';
  import DatePicker from './DatePicker.svelte';
  let { value = $bindable('') }: { value?: string } = $props();
</script>
<div class="end-field">
  <span>{$t('subscriptions.end_date')}</span>
  <div>
    <DatePicker bind:value label={$t('subscriptions.end_date')} />
    {#if value}<button type="button" onclick={() => value = ''}>{$t('common.clear')}</button>{/if}
  </div>
  {#if !value}<small>{$t('subscriptions.no_end')}</small>{/if}
</div>
<style>
  .end-field {display:grid;gap:.3rem;min-width:0;font-size:.78rem;color:var(--text-secondary)}
  .end-field > span {text-transform:uppercase;font-size:.75rem;letter-spacing:.04em}
  .end-field > div {display:flex;gap:.5rem;align-items:center}
  button {background:none;color:var(--text-primary);border:1px solid var(--border-default);padding:.5rem;border-radius:var(--radius-sm);cursor:pointer}
</style>
