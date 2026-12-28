<script setup lang="ts">

import { computed, ref } from 'vue';
import { locale, useI18n } from '@/i18n';
import type { HistoryPoint, HistoryRange } from '@/types';
import {
  chartLines,
  DAY_MS,
  formatCpu,
  formatMemory,
  nearestSpot,
  type ChartMetric,
} from '@/utils/performance';

interface Props {
  points: HistoryPoint[];
  metric: ChartMetric;
  range: HistoryRange;
}

const props = defineProps<Props>();

const { t } = useI18n();

const WIDTH = 600;
const HEIGHT = 140;

const format = computed(() => (props.metric === 'memory' ? formatMemory : formatCpu));
const lines = computed(() => chartLines(props.points, props.metric, WIDTH, HEIGHT));

const timeFormat = computed(() => {
  const span = (props.points.at(-1)?.at ?? 0) - (props.points[0]?.at ?? 0);
  return new Intl.DateTimeFormat(
    locale.value,
    span > DAY_MS ? { day: 'numeric', month: 'short' } : { hour: '2-digit', minute: '2-digit' },
  );
});

const momentFormat = computed(
  () =>
    new Intl.DateTimeFormat(locale.value, {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }),
);

/** Where the pointer is on the plot, from 0 to `WIDTH`. */
const pointer = ref<number | null>(null);

/** The point under the pointer, with its place as percentages of the plot. */
const reading = computed(() => {
  if (pointer.value === null) {
    return null;
  }
  const index = nearestSpot(lines.value.spots, pointer.value);
  const point = props.points[index];
  const spot = lines.value.spots[index];
  if (!point || !spot) {
    return null;
  }
  const memory = props.metric === 'memory';
  return {
    when: momentFormat.value.format(point.at),
    average: format.value(memory ? point.memory : point.cpu),
    highest: format.value(memory ? point.memoryMax : point.cpuMax),
    left: `${(spot.x / WIDTH) * 100}%`,
    averageTop: `${(spot.average / HEIGHT) * 100}%`,
    highestTop: `${(spot.highest / HEIGHT) * 100}%`,
    late: spot.x > WIDTH / 2,
  };
});

function follow(event: PointerEvent) {
  const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
  pointer.value = box.width ? ((event.clientX - box.left) / box.width) * WIDTH : null;
}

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
      <span class="muted" :data-testid="`chart_${metric}_top`">{{ format(lines.peak) }}</span>
    </figcaption>

    <template v-if="points.length">
      <div class="chart_body">
        <ul class="chart_scale muted" :data-testid="`chart_${metric}_scale`">
          <li v-for="level in lines.levels" :key="level.value">{{ format(level.value) }}</li>
        </ul>
        <div
          class="chart_area"
          :data-testid="`chart_${metric}_area`"
          @pointerdown="follow"
          @pointermove="follow"
          @pointerleave="pointer = null"
          @pointercancel="pointer = null"
        >
          <svg
            class="chart_plot"
            :viewBox="`0 0 ${WIDTH} ${HEIGHT}`"
            preserveAspectRatio="none"
            role="img"
            :aria-label="`${t.performance.chart[metric]}, ${t.performance.ranges[range]}`"
          >
            <line
              v-for="level in lines.levels"
              :key="level.value"
              class="chart_level"
              x1="0"
              :x2="WIDTH"
              :y1="level.y"
              :y2="level.y"
            />
            <polyline class="chart_highest" :points="lines.highest" />
            <polyline class="chart_average" :points="lines.average" />
          </svg>
          <Transition name="reading">
            <div v-if="reading" class="chart_reading">
              <span class="reading_line" :style="{ left: reading.left }"></span>
              <span
                class="reading_dot reading_dot_highest"
                :style="{ left: reading.left, top: reading.highestTop }"
              ></span>
              <span
                class="reading_dot"
                :style="{ left: reading.left, top: reading.averageTop }"
              ></span>
              <div
                class="reading_box"
                :class="{ reading_box_late: reading.late }"
                :style="{ left: reading.left }"
                :data-testid="`chart_${metric}_reading`"
              >
                <strong>{{ reading.when }}</strong>
                <span>{{ t.performance.chartLegend.average }} {{ reading.average }}</span>
                <span>{{ t.performance.chartLegend.highest }} {{ reading.highest }}</span>
              </div>
            </div>
          </Transition>
        </div>
        <div class="chart_axis muted">
          <span v-for="edge in edges" :key="edge">{{ edge }}</span>
        </div>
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

.chart_body {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr);
  gap: 8px;
  margin-top: 6px;
}

.chart_scale {
  display: flex;
  flex-direction: column;
  justify-content: space-between;
  height: 140px;
  margin: 0;
  padding: 0;
  list-style: none;
  text-align: right;
  white-space: nowrap;
  font-size: 12px;

  // Without a height of its own, each value is centered on its line.
  li {
    height: 0;
    line-height: 0;
  }
}

// Vertical swipes keep scrolling the page.
.chart_area {
  position: relative;
  height: 140px;
  cursor: crosshair;
  touch-action: pan-y;
}

.chart_reading {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.reading_line,
.reading_dot,
.reading_box {
  position: absolute;
  transition:
    left 0.12s ease-out,
    top 0.12s ease-out,
    transform 0.12s ease-out;
}

.reading_line {
  top: 0;
  bottom: 0;
  border-left: 1px solid var(--nas-muted);
}

.reading_dot {
  width: 10px;
  height: 10px;
  margin: -5px 0 0 -5px;
  border: 2px solid var(--nas-surface);
  border-radius: 50%;
  background: var(--accent);
}

.reading_dot_highest {
  background: var(--nas-muted);
}

.reading_box {
  top: 0;
  z-index: 1;
  display: grid;
  gap: 2px;
  padding: 8px 10px;
  border: 1px solid var(--nas-border);
  border-radius: 9px;
  background: var(--nas-panel);
  color: var(--nas-foreground);
  font-size: 12px;
  white-space: nowrap;
  transform: translateX(12px);
}

.reading_box_late {
  transform: translateX(calc(-100% - 12px));
}

.reading-enter-active,
.reading-leave-active {
  transition: opacity 0.15s;
}

.reading-enter-from,
.reading-leave-to {
  opacity: 0;
}

@media (prefers-reduced-motion: reduce) {
  .reading_line,
  .reading_dot,
  .reading_box,
  .reading-enter-active,
  .reading-leave-active {
    transition: none;
  }
}

.chart_plot {
  width: 100%;
  height: 140px;
  // The lines at the top and at the bottom of the scale stay whole.
  overflow: visible;

  polyline {
    fill: none;
    stroke-width: 2;
    vector-effect: non-scaling-stroke;
  }
}

.chart_level {
  stroke: var(--nas-border);
  stroke-width: 1;
  vector-effect: non-scaling-stroke;
}

.chart_average {
  stroke: var(--accent);
}

.chart_highest {
  stroke: var(--nas-muted);
  stroke-dasharray: 4 3;
}

.chart_axis {
  grid-column: 2;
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
