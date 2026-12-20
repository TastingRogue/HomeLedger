<script lang="ts">
  import Icon from './Icon.svelte';
  import { t } from '#lib/i18n/index.ts';

  let { open, toggle, cyberpunk = false }: {
    open: boolean;
    toggle: () => void;
    cyberpunk?: boolean;
  } = $props();
</script>

<header class="mobile-header" class:cyberpunk>
  <button type="button" onclick={toggle} aria-expanded={open}
    aria-label={$t(open ? 'a11y.close_menu' : 'a11y.open_menu')}>
    <Icon name="menu" size={23} />
  </button>
  <a class="brand" href="/dashboard">HomeLedger</a>
  <a href="/buscar" aria-label={$t('nav.search')}><Icon name="search" size={21} /></a>
  <a href="/alertas" aria-label={$t('nav.alerts')}><Icon name="bell" size={21} /></a>
</header>

<style>
  .mobile-header {
    display: none;
    position: fixed;
    inset: 0 0 auto;
    z-index: 100;
    align-items: center;
    height: calc(56px + env(safe-area-inset-top, 0px));
    padding: env(safe-area-inset-top, 0px) 8px 0;
    background: var(--bg-default);
    color: var(--text-primary);
    border-bottom: 1px solid var(--border-default);
  }
  .mobile-header :is(button, a) {
    display: grid;
    place-items: center;
    min-width: 44px;
    min-height: 44px;
    padding: 0;
    border: none;
    background: transparent;
    color: inherit;
    text-decoration: none;
  }
  .mobile-header .brand {
    margin-right: auto;
    font-size: 1.1rem;
    font-weight: 700;
  }
  .mobile-header.cyberpunk {
    background: #160c12;
    border-color: #52313d;
    color: var(--cp-yellow);
  }
  .cyberpunk .brand {
    font: 600 21px 'HL Rajdhani', sans-serif;
    text-transform: uppercase;
    letter-spacing: 1px;
  }
  @media (width < 1024px) {
    .mobile-header:not(.cyberpunk) { display: flex; }
  }
  @media (max-width: 720px) {
    .mobile-header.cyberpunk { display: flex; }
  }
</style>
