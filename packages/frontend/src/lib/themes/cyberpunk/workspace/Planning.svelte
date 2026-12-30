<script lang="ts">
  import { display } from '#lib/stores/displayCurrency.ts';
  import DisplayCurrency from '#lib/components/DisplayCurrency.svelte';
  import Panel from './Panel.svelte'; import Meter from './Meter.svelte';
  import Icon from '#lib/components/Icon.svelte'; import LineChart from '#lib/components/LineChart.svelte';
  import { apiGet } from '#lib/api/client.ts';
  import { number as n, text, rows, type Model, type Actions } from './model';
  let { m, a }: { m: Model; a: Actions } = $props();
  let goalFilter = $state(''); let schedule = $state<ReturnType<typeof rows> | null>(null); let selectedLoan = $state(0);
  let range = $state('1y'); let history = $state<ReturnType<typeof rows> | null>(null); let error = $state('');
  const goals = $derived(m.goals.filter(row => !goalFilter || row.status === goalFilter));
  const monthly = $derived(m.loans.filter(row=>row.status!=='paid').reduce((sum,row) => { const p=n(row.principal), r=n(row.interestRate)/1200, months=n(row.term); return sum + (r ? p*r/(1-Math.pow(1+r,-months)) : months ? p/months : 0); },0));
  async function showSchedule(id: number) { try { error=''; schedule=rows(await apiGet(`/loans/${id}/schedule`)); selectedLoan=id; } catch(e) { error=e instanceof Error?e.message:String(e); } }
  async function changeRange(value: string) { try { error=''; history=rows(await apiGet('/networth/history',{range:value})); range=value; } catch(e) { error=e instanceof Error?e.message:String(e); } }
</script>
{#if error}<p class="cp-error" role="alert">{error}</p>{/if}
{#if m.route === 'metas'}
  <DisplayCurrency />
  <div class="cp-toolbar"><div class="cp-tabs">{#each [['',m.t('search.entity_all')],['Activa',m.t('cyberpunk.in_progress')],['Completada',m.t('import.hist_completed')]] as [value,label]}<button class:active={goalFilter === value} onclick={() => goalFilter=value}>{label}</button>{/each}</div><button class="cp-button" onclick={() => a.edit('goals')}>+ {m.t('cyberpunk.new_goal')}</button></div>
  <div class="cp-goal-grid">
    {#each goals as goal}
      {@const spending = goal.trackingMode === 'monthly_expenses'}
      {@const manual = !goal.trackingMode || goal.trackingMode === 'manual'}
      <Panel title={text(goal.name)} class="cp-goal-panel">
        {#snippet action()}<button class="cp-icon-button" aria-label={m.t('cyberpunk.edit_goal')} onclick={() => a.edit('goals',goal)}>···</button>{/snippet}
        <div class="cp-goal-numbers"><strong>{$display.money(n(goal.targetAmount))}</strong><span class="cp-cyan">{Math.round(n(goal.savedAmount)/Math.max(1,n(goal.targetAmount))*100)}%<small>{m.t(spending ? 'goals.spent_month' : 'cyberpunk.saved')}</small></span></div>
        <p class="cp-muted">{m.t(spending ? 'goals.mode_monthly_expenses' : manual ? 'goals.mode_manual' : 'goals.mode_accounts')}{#if spending} · {m.t(goal.trackingState === 'over_limit' ? 'goals.over_limit' : 'goals.within_limit')} · {text(goal.period)}{/if}</p>
        <Meter value={n(goal.savedAmount)} max={n(goal.targetAmount)} tone={spending && goal.trackingState === 'over_limit' ? 'red' : 'cyan'} label={text(goal.name)}/>
        <div class="cp-stats plain">
          <div class="cp-stat"><span>{m.t(spending ? 'goals.spent_month' : 'dashboard.saved')}</span><b class="cp-number cp-cyan">{$display.money(n(goal.savedAmount))}</b></div>
          <div class="cp-stat"><span>{m.t('dashboard.remaining')}</span><b class="cp-number cp-red">{$display.money(Math.max(0,n(goal.targetAmount)-n(goal.savedAmount)))}</b></div>
          {#if !spending}<div class="cp-stat"><span>{m.t('cyberpunk.target_date')}</span><b>{m.date(goal.deadline)}</b></div>{/if}
        </div>
        <footer class="cp-card-footer"><Icon name="target" size={21}/><span>{manual ? (goal.status === 'Completada' ? m.t('alerts.filter_goal_completed') : m.t('cyberpunk.every_contribution_counts')) : m.t('goals.automatic')}</span>
          {#if manual}<button class="cp-button small ghost" onclick={() => a.edit('withdraw',goal)} disabled={n(goal.savedAmount)<=0}>{m.t('goals.withdraw_btn')}</button><button class="cp-button small ghost" onclick={() => a.edit('fund',goal)} disabled={goal.status === 'Completada'}>+ {m.t('cyberpunk.add_funds')}</button>{/if}
        </footer>
      </Panel>
    {:else}<p class="cp-empty">{m.t('cyberpunk.no_goals_in_this_view')}</p>{/each}
  </div>
{:else if m.route === 'prestamos'}
  <div class="cp-toolbar"><div class="cp-stats plain"><div class="cp-stat"><span>{m.t('cyberpunk.remaining_principal')}</span><strong class="cp-yellow">{m.money(m.loans.reduce((sum,row)=>sum+n(row.remainingAmount),0))}</strong></div><div class="cp-stat"><span>{m.t('cyberpunk.monthly_scheduled_payment')}</span><strong class="cp-red">{m.money(monthly)}</strong></div><div class="cp-stat"><span>{m.t('nav.loans')}</span><strong class="cp-cyan">{m.loans.length}</strong></div></div><button class="cp-button ghost" onclick={() => a.edit('loans')}>+ {m.t('loans.new')}</button></div>
  <div class="cp-loan-list">{#each m.loans as loan}<Panel title={text(loan.name)}><div class="cp-loan-content"><div><span class="cp-muted">{m.t('loans.remaining')}</span><strong class="cp-big cp-yellow">{m.money(loan.remainingAmount)}</strong><Meter value={n(loan.principal)-n(loan.remainingAmount)} max={n(loan.principal)} label={text(loan.name)}/></div><div><span class="cp-muted">{m.t('cyberpunk.annual_interest')}</span><strong class="cp-number">{n(loan.interestRate)}%</strong></div><div><span class="cp-muted">{m.t('loans.term')}</span><strong>{n(loan.term)} {m.t('cyberpunk.months')}</strong></div><div class="cp-loan-actions"><Icon name="credit-card" size={34}/><button class="cp-button small ghost" onclick={() => a.edit('loan-detail',loan)}>{m.t('cyberpunk.view_schedule')} →</button><button class="cp-button small" onclick={() => a.edit('payment',loan)}>{m.t('loans.record_payment')}</button><button class="cp-link" onclick={() => a.edit('loans',loan)}>{m.t('receipts.edit')}</button><button class="cp-link cp-red" onclick={()=>a.edit('loan-delete',loan)}>{m.t('receipts.delete')}</button></div></div></Panel>{:else}<p class="cp-empty">{m.t('cyberpunk.no_loans_yet')}</p>{/each}</div>
  {#if m.loans.length}<Panel title={m.t('loans.schedule_title') + ' · ' + text((m.loans.find(row => row.id === selectedLoan) ?? m.loans[0])?.name)}><div class="cp-table-wrap cp-scroll-table"><table class="cp-table"><thead><tr><th>{m.t('loans.sched_month')}</th><th>{m.t('loans.sched_payment')}</th><th>{m.t('loans.payment_principal')}</th><th>{m.t('loans.payment_interest')}</th><th>{m.t('loans.sched_balance')}</th></tr></thead><tbody>{#each schedule ?? m.schedule as row}<tr><td>{n(row.month)}</td><td class="cp-number">{m.money(row.payment)}</td><td class="cp-number cp-cyan">{m.money(row.principal)}</td><td class="cp-number cp-red">{m.money(row.interest)}</td><td class="cp-number">{m.money(row.remainingBalance)}</td></tr>{/each}</tbody></table></div></Panel>{/if}
{:else}
  <DisplayCurrency />
  <div class="cp-networth-top"><div><span class="cp-muted">{m.t('nav.networth')}</span><strong class="cp-hero-number">{$display.money(n(m.networth.netWorth))}</strong></div><div><span>{m.t('networth.total_assets')}</span><strong class="cp-cyan">{$display.money(n(m.networth.totalAssets))}</strong></div><div><span>{m.t('networth.total_liabilities')}</span><strong class="cp-red">{$display.money(n(m.networth.totalLiabilities))}</strong></div></div>
  <Panel title={m.t('cyberpunk.net_worth_over_time')}>
    {#snippet action()}<div class="cp-tabs">{#each ['1m','6m','1y','all'] as value}<button class:active={range === value} onclick={() => changeRange(value)}>{value}</button>{/each}</div>{/snippet}
    {#if (history ?? m.history).length}<LineChart labels={(history ?? m.history).map(row => m.date(row.date))} datasets={[{label:m.t('nav.networth'),data:(history ?? m.history).map(row => $display.convert(n(row.netWorth))),borderColor:'#6ff4ed',backgroundColor:'#6ff4ed22',fill:true}]} height={245}/>{:else}<p class="cp-empty">{m.t('cyberpunk.history_will_appear_as_daily_snapshots_are_recorded')}</p>{/if}
  </Panel>
  <div class="cp-two">{#each [['assets',m.t('networth.assets_section')],['liabilities',m.t('networth.liabilities_section')]] as [entity,title]}<Panel {title}>{#snippet action()}<button class="cp-button ghost small" onclick={() => a.edit(entity)}>+ {m.t('categories.subcategory_add')}</button>{/snippet}<div class="cp-table-wrap"><table class="cp-table"><thead><tr><th>{m.t('receipts.form_name')}</th><th>{m.t('networth.form_value')}</th><th></th></tr></thead><tbody>{#each rows(m.networth[entity]) as row}<tr><td>{text(row.name)}</td><td class="cp-number" class:cp-red={entity === 'liabilities'}>{$display.money(n(entity === 'assets' ? row.value : row.balance))}</td><td><button class="cp-icon-button" aria-label={m.t('receipts.edit')} onclick={() => a.edit(entity,row)}>···</button></td></tr>{:else}<tr><td colspan="3" class="cp-empty">{m.t('cyberpunk.no_records_yet')}</td></tr>{/each}</tbody></table></div></Panel>{/each}</div>
{/if}
