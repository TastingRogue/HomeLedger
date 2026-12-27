<script lang="ts">
  import { deleteAllAlerts } from '#lib/api/alerts.ts';
  import { t } from '#lib/i18n/index.ts';

  let { alerts, refresh, cyberpunk = false }: {
    alerts: { id: number }[];
    refresh: () => Promise<void>;
    cyberpunk?: boolean;
  } = $props();
  let pending = $state(false);
  let failed = $state(false);

  async function clearHistory() {
    if (pending || !alerts.length) return;
    const throughId = alerts.reduce((max, alert) => Math.max(max, alert.id), 0);
    if (!window.confirm($t('alerts.delete_all_confirm', { count: alerts.length }))) return;
    pending = true;
    failed = false;
    try {
      await deleteAllAlerts(throughId);
      await refresh();
    } catch {
      failed = true;
    } finally {
      pending = false;
    }
  }
</script>

{#if alerts.length}
  <button type="button" class={cyberpunk ? 'cp-button danger' : 'clear-alerts'}
    onclick={clearHistory} disabled={pending}>
    {$t('alerts.delete_all')}
  </button>
  {#if failed}<span role="alert">{$t('common.error_deleting')}</span>{/if}
{/if}

<style>
  .clear-alerts {
    padding: 0.5rem 0.8rem;
    border: 1px solid currentColor;
    border-radius: var(--radius-sm);
    background: transparent;
    color: var(--accent-red);
    font-size: 0.85rem;
    cursor: pointer;
  }
  .clear-alerts:hover { background: var(--tag-red-bg); }
  .clear-alerts:disabled { opacity: 0.6; cursor: wait; }
</style>
