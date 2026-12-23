<script setup lang="ts">

import { computed } from 'vue';
import { locale, useI18n } from '@/i18n';
import type { HistoryPoint, HistoryRange } from '@/types';
import { chartLines, formatCpu, formatMemory, type ChartMetric } from '@/utils/performance';

interface Props {
  points: HistoryPoint[];
  metric: ChartMetric;
  range: HistoryRange;
}

const props = defineProps<Props>();

const { t } = useI18n();

const WIDTH = 600;
const HEIGHT = 140;
/** The least top of the scale, so that a quiet unit does not look busy. */
const LEAST: Record<ChartMetric, number> = { memory: 64 * 1024 * 1024, cpu: 100 };

const format = computed(() => (props.metric === 'memory' ? formatMemory : formatCpu));
const lines = computed(() =>
  chartLines(props.points, props.metric, WIDTH, HEIGHT, LEAST[props.metric]),
);

const timeFormat = computed(
  () =>
    new Intl.DateTimeFormat(
      locale.value,
      props.range === 'day'
        ? { hour: '2-digit', minute: '2-digit' }
        : { day: 'numeric', month: 'short' },
    ),
);

const edges = computed(() => {
  const first = props.points[0];
  const last = props.points.at(-1);
  return first && last ? [timeFormat.value.format(first.at), timeFormat.value.format(last.at)] : [];
});

</script>

<template>
  <figure class="performance_chart surface_card" :data-testid="`chart_${metric}`">
    <figcaption class="chart_heading">
      <strong>{{ t.performance.chart[metric] }}</strong>
      <span class="muted" :data-testid="`chart_${metric}_top`">{{ format(lines.top) }}</span>
    </figcaption>

    <template v-if="points.length">
      <svg
        class="chart_plot"
        :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
        preserveAspectRatio="none"
        role="img"
        :aria-label="`${t.performance.chart[metric]}, ${t.performance.ranges[range]}`"
      >
        <polyline class="chart_highest" :points="lines.highest" />
        <polyline class="chart_average" :points="lines.average" />
      </svg>
      <div class="chart_axis muted">
        <span v-for="edge in edges" :key="edge">{{ edge }}</span>
      </div>
      <ul class="chart_legend muted">
        <li class="legend_average">{{ t.performance.chartLegend.average }}</li>
        <li class="legend_highest">{{ t.performance.chartLegend.highest }}</li>
      </ul>
    </template>
    <p v-else class="muted chart_empty">{{ t.performance.noHistory }}</p>
  </figure>
</template>

<style scoped lang="scss">

.performance_chart {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 14px 16px;
}

.chart_heading {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 8px;
}

.chart_plot {
  width: 100%;
  height: 140px;
  border-bottom: 1px solid var(--nas-border);

  polyline {
    fill: none;
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }
}

.chart_average {
  stroke: var(--accent);
}

.chart_highest {
  stroke: var(--nas-muted);
  stroke-dasharray: 4 3;
}

.chart_axis {
  display: flex;
  justify-content: space-between;
  font-size: 12px;
}

.chart_legend {
  display: flex;
  gap: 16px;
  margin: 0;
  padding: 0;
  list-style: none;
  font-size: 12px;

  li::before {
    content: '';
    display: inline-block;
    width: 14px;
    margin-right: 6px;
    vertical-align: middle;
    border-top: 2px solid var(--accent);
  }

  .legend_highest::before {
    border-top: 2px dashed var(--nas-muted);
  }
}

.chart_empty {
  padding: 24px 0;
  text-align: center;
}

</style>
