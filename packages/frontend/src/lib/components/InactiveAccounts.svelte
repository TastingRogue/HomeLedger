<script lang="ts">
  import { listInactiveAccounts, reactivateAccount, type AccountData } from '#lib/api/accounts.ts';
  import { t } from '#lib/i18n/index.ts';
  import { formatCurrency } from '#lib/utils/format.ts';
  let { onchange }: { onchange: () => Promise<void> } = $props();
  let rows = $state<AccountData[]>([]);
  let open = $state(false);
  let loading = $state(false);
  let busy = $state<number | null>(null);
  let error = $state('');
  let success = $state('');
  async function load() {
    loading = true; error = '';
    try { rows = await listInactiveAccounts(); } catch (e) { error = e instanceof Error ? e.message : $t('common.error'); }
    finally { loading = false; }
  }
  async function restore(row: AccountData) {
    busy = row.id; error = ''; success = '';
    try { await reactivateAccount(row.id, row.name); await load(); await onchange(); success = $t('accounts.reactivated'); }
    catch (e) { error = e instanceof Error ? e.message : $t('common.error'); }
    finally { busy = null; }
  }
</script>
<section class="inactive-accounts">
  <button class="toggle" aria-expanded={open} onclick={() => { open = !open; if (open) void load(); }}>{open ? '▾' : '▸'} {$t('accounts.inactive_accounts')}</button>
  {#if open}
    <p>{$t('accounts.reactivate_help')}</p>
    {#if error}<p role="alert">{error}</p>{/if}
    {#if success}<p role="status">{success}</p>{/if}
    {#if loading}<p>{$t('common.loading')}</p>{:else}
      {#each rows as row (row.id)}
        <div class="inactive-row">
          <label>{$t('accounts.form_name')}<input bind:value={row.name} maxlength="100" disabled={busy !== null}/></label>
          <span>{formatCurrency(row.calculatedBalance ?? row.initialBalance, row.currency)}</span>
          <button disabled={busy !== null || !row.name.trim()} onclick={() => restore(row)}>{$t('accounts.reactivate')}</button>
        </div>
      {:else}<p>{$t('accounts.no_inactive')}</p>{/each}
    {/if}
  {/if}
</section>
<style>
  .inactive-accounts { margin:1rem 0; padding:1rem; border:1px solid var(--border-subtle); background:var(--bg-surface); border-radius:var(--radius-md); }
  button { padding:.55rem .8rem; border:1px solid var(--border-subtle); border-radius:var(--radius-sm); background:var(--bg-hover); color:var(--text-primary); cursor:pointer; }
  button:disabled { opacity:.5; cursor:default; }
  .toggle { font-weight:600; }
  p { margin:.8rem 0; font-size:.85rem; color:var(--text-secondary); line-height:1.5; }
  .inactive-row { display:flex; gap:1rem; align-items:end; flex-wrap:wrap; padding:.75rem 0; border-top:1px solid var(--border-subtle); }
  label { display:grid; gap:.35rem; flex:1 1 12rem; font-size:.8rem; }
  input { width:100%; min-width:0; padding:.6rem; background:var(--bg-input); color:var(--text-primary); border:1px solid var(--border-subtle); border-radius:var(--radius-sm); }
  span { align-self:center; font-variant-numeric:tabular-nums; }
</style>
