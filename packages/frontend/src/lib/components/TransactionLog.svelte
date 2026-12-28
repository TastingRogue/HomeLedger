<script lang="ts">
  import { formatCurrency, formatDateShort } from '#lib/utils/format.ts';
  import { t } from '#lib/i18n/index.ts';
  interface Entry { accountCurrency?:string; id:number;name:string;amount:number;type:string;date:string;categoryName?:string|null;accountName?:string|null }
  let {items,open,edit,remove}:{items:Entry[];open:(row:Entry)=>void;edit:(row:Entry)=>void;remove:(row:Entry)=>void}=$props();
</script>
<section class="cp-panel">
  <header class="cp-panel-head"><h2>{$t('transactions.title')}</h2></header>
  <div class="cp-panel-body cp-table-wrap"><table class="cp-table"><thead><tr><th>{$t('transactions.col_date')}</th><th>{$t('transactions.col_name')}</th><th>{$t('transactions.col_category')}</th><th>{$t('transactions.col_account')}</th><th class="cp-right">{$t('transactions.col_amount')}</th><th></th></tr></thead><tbody>
    {#each items as row(row.id)}<tr><td>{formatDateShort(row.date)}</td><td><button class="cp-text-button" onclick={()=>open(row)}>{row.name}</button></td><td>{row.categoryName||'—'}</td><td>{row.accountName||'—'}</td><td class="cp-number cp-right" class:cp-red={row.type==='Gasto'} class:cp-cyan={row.type==='Ingreso'}>{row.type==='Gasto'?'−':'+'}{formatCurrency(Math.abs(row.amount), row.accountCurrency)}</td><td><button class="cp-link" onclick={()=>edit(row)}>{$t('common.edit')}</button> <button class="cp-link cp-red" onclick={()=>remove(row)}>{$t('common.delete')}</button></td></tr>{/each}
  </tbody></table></div>
</section>

<style>
  @media (max-width: 680px) {
    .cp-table-wrap .cp-table, .cp-table tbody { display: block; min-width: 0; }
    .cp-table thead { position: absolute; clip-path: inset(50%); width: 1px; height: 1px; overflow: hidden; }
    .cp-table tbody tr {
      display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
      grid-template-areas: 'name amount' 'category account' 'date actions';
      gap: .35rem; align-items: center; padding: .75rem 0; border-bottom: 1px solid var(--border-default);
    }
    .cp-table tbody td { border: 0; padding: 0; overflow-wrap: anywhere; white-space: normal; color: var(--text-secondary); }
    .cp-table td:first-child { grid-area: date; font-size: .8rem; }
    .cp-table td:nth-child(2) { grid-area: name; font-weight: bold; }
    .cp-table td:nth-child(3) { grid-area: category; }
    .cp-table td:nth-child(4) { grid-area: account; text-align: right; }
    .cp-table td:nth-child(5) { grid-area: amount; }
    .cp-table td:last-child { grid-area: actions; display: flex; justify-content: flex-end; flex-wrap: wrap; gap: .65rem; }
    .cp-table button { min-height: 32px; max-width: 100%; overflow-wrap: anywhere; }
  }
</style>
