<script lang="ts">
  import { tick } from 'svelte';
  import { currencyConfig, preferences, SUPPORTED_CURRENCIES, type SupportedCurrency } from '#lib/stores/preferences.ts';
  import { t } from '#lib/i18n/index.ts';
  import { getIntlTag } from '#lib/i18n/registry.ts';
  import Icon from './Icon.svelte';

  let { value, label, onchange, options = SUPPORTED_CURRENCIES, disabled = false, compact = false, id, base }:
    { value:string; label:string; onchange:(code:string)=>void; options?:string[]; disabled?:boolean; compact?:boolean; id?:string; base?:string } = $props();
  let dialog: HTMLDialogElement;
  let search: HTMLInputElement;
  let query = $state('');
  const locale = $derived(getIntlTag($preferences.locale));
  const names = $derived(new Intl.DisplayNames([locale],{type:'currency'}));
  const symbol = (code:string) => currencyConfig[code as SupportedCurrency]?.symbol ?? '';
  function normalize(s:string) { return s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase(); }
  const ordered = $derived([...options].sort((a,b) => {
    const rank = (code:string) => code === value ? 0 : code === base ? 1 : 2;
    return rank(a) - rank(b) || a.localeCompare(b);
  }));
  const matches = $derived(ordered.filter(code =>
    normalize([code,names.of(code),symbol(code)].join(' ')).includes(normalize(query.trim()))));
  async function open() {
    query = '';
    await tick();
    dialog.showModal();
    const list = dialog.querySelector('.list');
    if (list) list.scrollTop = 0;
    search.focus();
  }
  function choose(code:string) {
    dialog.close();
    if (code !== value) onchange(code);
  }
  function navigate(e:KeyboardEvent) {
    const items = [search,...dialog.querySelectorAll<HTMLButtonElement>('.option')];
    const i = items.indexOf(document.activeElement as HTMLInputElement);
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      items[(i + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length]?.focus();
    } else if (e.key === 'Enter' && i === 0) {
      e.preventDefault();
      if (matches[0]) choose(matches[0]);
    }
  }
</script>

<button {id} class="currency-trigger" class:compact type="button" {disabled} onclick={open}
  aria-haspopup="dialog" aria-label={label+' · '+value} title={value ? names.of(value) : label}>
  <span class="symbol">{symbol(value)}</span><b>{value}</b>
  {#if !compact && value}<span class="name">{names.of(value)}</span>{/if}
  <svg width="14" height="14" viewBox="0 0 16 16" fill="none" stroke="currentColor" aria-hidden="true"><path d="m3 6 5 5 5-5" stroke-width="1.6"/></svg>
</button>
<dialog bind:this={dialog} aria-label={label} onkeydown={navigate}>
  <div class="top"><strong>{label}</strong><button type="button" aria-label={$t('common.close')} onclick={()=>dialog.close()}>×</button></div>
  <div class="find"><Icon name="search" size={17}/><input type="search" bind:this={search} bind:value={query} placeholder={$t('nav.search')} aria-label={$t('nav.search')} /></div>
  <div class="list">
    {#each matches as code (code)}
      <button class="option" type="button" aria-pressed={code===value} onclick={()=>choose(code)}>
        <span class="symbol">{symbol(code)}</span><b>{code}</b>
        <span class="name">{names.of(code)}{#if code === base}{' · '}{$t('accounts.currency_base')}{/if}</span>
        {#if code===value}<strong aria-hidden="true">✓</strong>{/if}
      </button>
    {:else}<p>{$t('search.no_results')}</p>{/each}
  </div>
</dialog>

<style>
  .currency-trigger, dialog button { display:flex; align-items:center; gap:.55rem; cursor:pointer; color:var(--text-primary); font:inherit; font-size:.88rem; text-align:left; background:transparent; border:0; padding:.45rem .7rem; min-height:42px; text-transform:none; letter-spacing:normal; }
  button.currency-trigger { width:100%; min-width:0; border:1px solid var(--border-default); border-radius:var(--radius-sm); background:var(--bg-elevated); }
  button.currency-trigger:disabled { cursor:default; opacity:.8; }
  button.compact { width:auto; min-height:36px; padding:.25rem .55rem; }
  .currency-trigger svg { flex:none; margin-left:auto; }
  .name { min-width:0; color:var(--text-secondary); text-transform:none; letter-spacing:normal; font-weight:400; }
  .currency-trigger .name { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
  .symbol { display:grid; place-items:center; flex:none; min-width:2rem; height:1.75rem; font-size:.82rem; font-weight:700; color:var(--accent-blue); background:color-mix(in srgb,currentColor 10%,transparent); border-radius:var(--radius-sm); }
  .compact .symbol { height:1.5rem; min-width:1.6rem; }
  dialog { margin:auto; padding:1rem; width:min(26rem,94vw); max-height:90dvh; border:1px solid var(--border-default); border-radius:var(--radius-lg); background:var(--bg-surface); color:var(--text-primary); box-shadow:0 18px 60px #0005; }
  dialog[open] { display:flex; flex-direction:column; gap:.7rem; }
  dialog::backdrop { background:#050812a8; }
  .top,.find { display:flex; align-items:center; justify-content:space-between; gap:.55rem; font-size:1rem; }
  .top button { font-size:1.35rem; min-height:34px; padding:.2rem .55rem; }
  .find { background:var(--bg-elevated); border:1px solid var(--border-default); padding:0 .7rem; border-radius:var(--radius-sm); }
  .find input { background:transparent; color:inherit; border:0; padding:.7rem 0; width:100%; font:inherit; outline:none; }
  dialog .find input[type=search]:focus { outline:none !important; box-shadow:none !important; border-color:transparent !important; }
  .find:focus-within,button:focus-visible { outline:2px solid var(--accent-blue); outline-offset:1px; }
  .list { overflow-y:auto; overscroll-behavior:contain; height:min(23rem,55dvh); padding:3px; }
  .option { width:100%; display:grid; grid-template-columns:2.25rem 3rem 1fr 1rem; min-height:48px; border-radius:var(--radius-sm); }
  .option:hover,.currency-trigger:hover { background:color-mix(in srgb,var(--accent-blue) 8%,var(--bg-elevated)); }
  .option[aria-pressed=true] { background:color-mix(in srgb,var(--accent-blue) 14%,var(--bg-surface)); color:var(--accent-blue); }
  :global([data-ui='cyberpunk']) dialog { border-color:var(--accent-yellow); border-radius:0; }
  :global([data-ui='cyberpunk']) .top strong { color:var(--accent-yellow); text-transform:uppercase; }
</style>
