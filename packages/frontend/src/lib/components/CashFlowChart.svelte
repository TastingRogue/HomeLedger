<script lang="ts">
  import { onMount, onDestroy } from 'svelte';
  import { browser } from '$app/env';
  import { watchChartTheme } from '#lib/utils/chart-theme.ts';
  import type { Chart, ChartDataset } from 'chart.js';
  let { labels, datasets, height = 200, formatValue, description }: {
    labels: string[]; datasets: ChartDataset<'line', (number | null)[]>[];
    height?: number; formatValue: (value: number) => string; description: string;
  } = $props();
  let canvas: HTMLCanvasElement;
  let chart: Chart<'line', (number | null)[]> | undefined;
  let disposed = false;
  let stop: (() => void) | undefined;
  const series = () => datasets.map(row => ({ ...row, borderWidth: 2, pointRadius: 0, pointHoverRadius: 4, tension: 0, spanGaps: false }));
  onMount(async () => {
    if (!browser) return;
    const { Chart, registerables } = await import('chart.js');
    if (disposed) return;
    Chart.register(...registerables);
    chart = new Chart<'line', (number | null)[]>(canvas, {
      type: 'line', data: { labels, datasets: series() },
      options: { responsive: true, maintainAspectRatio: false,
        interaction: { intersect: false, mode: 'index' },
        plugins: { legend: { display: false }, tooltip: { callbacks: { label: ctx => `${ctx.dataset.label}: ${formatValue(Number(ctx.raw))}` } } },
        scales: { x: { ticks: { maxRotation: 0, maxTicksLimit: 8 } }, y: { beginAtZero: true, ticks: { callback: value => formatValue(Number(value)), maxTicksLimit: 5 } } },
      },
    });
    stop = watchChartTheme(chart);
  });
  $effect(() => {
    const nextLabels = labels, nextSeries = series();
    if (chart) { chart.data.labels = nextLabels; chart.data.datasets = nextSeries; chart.update('none'); }
  });
  onDestroy(() => { disposed = true; stop?.(); chart?.destroy(); });
</script>
<div class="cash-flow-chart" style:height="{height}px"><canvas bind:this={canvas} aria-label={description}></canvas></div>
<style>.cash-flow-chart { position: relative; min-width: 0; width: 100%; }</style>
