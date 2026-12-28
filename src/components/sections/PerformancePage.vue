<script setup lang="ts">

import { computed } from 'vue';
import { locale, useI18n } from '@/i18n';
import { useSharedPerformance } from '@/composables/usePerformance';
import type { HistoryRange, PerformanceAlert, TracedEvent, TracedOperation } from '@/types';
import {
  formatAlertValue,
  formatCpu,
  formatDuration,
  formatMemory,
  machineUnits,
  nameOf,
} from '@/utils/performance';
import { NasEmptyState, NasSwitch } from '@valeriogc/nas-base-app';

import EventTable from '@/components/performance/EventTable.vue';
import PerformanceChart from '@/components/performance/PerformanceChart.vue';
import UnitTable from '@/components/performance/UnitTable.vue';

import performanceIcon from '@/assets/icons/performance.svg?url';

defineOptions({ name: 'PerformancePage' });

const RANGES: HistoryRange[] = ['hour', 'sixHours', 'twelveHours', 'day', 'boot'];

const { t } = useI18n();
const { overview, error, busy, uptimeKnown, unit, range, history, load, choose, toggleTracing } =
  useSharedPerformance();

const period = computed({
  get: () => range.value,
  set: (next: HistoryRange) => void choose(unit.value, next),
});

const units = computed(() => machineUnits(overview.value?.units ?? []));
const kinds = computed(() => t.value.performance.kinds);
const name = (id: string, label?: string) =>
  nameOf(id, overview.value?.units ?? [], kinds.value, label);

const tracing = computed({
  get: () => overview.value?.service.enabled ?? false,
  set: (enabled: boolean) => void toggleTracing(enabled),
});

/** Summaries, history and events are shown only while the tracing runs. */
const tracked = computed(() =>
  Boolean(overview.value?.available && overview.value.service.enabled),
);
const starting = computed(() => tracked.value && !overview.value?.units.length);

const idle = computed(() => {
  const current = overview.value;
  if (!current || tracked.value) {
    return null;
  }
  const { performance } = t.value;
  return current.available
    ? { title: performance.offTitle, description: performance.off }
    : { title: performance.unavailableTitle, description: performance.unavailable };
});

const summary = computed(() => {
  const { machine, swap } = units.value;
  if (!machine) {
    return [];
  }
  const used = machine.capacity
    ? `${formatMemory(machine.memory)} / ${formatMemory(machine.capacity)}`
    : formatMemory(machine.memory);
  const peak = (value: number | undefined) => (value === undefined ? '-' : formatMemory(value));
  return [
    { key: 'memory', value: used },
    { key: 'peakDay', value: peak(machine.peakDay?.value) },
    { key: 'peakMonth', value: peak(machine.peakMonth?.value) },
    { key: 'peakAll', value: peak(machine.peakAll.value) },
    { key: 'cpu', value: formatCpu(machine.cpu) },
    {
      key: 'swap',
      value: swap?.capacity ? `${formatMemory(swap.memory)} / ${formatMemory(swap.capacity)}` : '-',
    },
  ] as const;
});

const timeFormat = computed(
  () => new Intl.DateTimeFormat(locale.value, { dateStyle: 'short', timeStyle: 'short' }),
);
const when = (at: number) => timeFormat.value.format(at);

const joined = (...parts: (string | false | undefined)[]) => parts.filter(Boolean).join(' · ');

function alertEvent(alert: PerformanceAlert): TracedEvent {
  const { performance } = t.value;
  return {
    key: `performance_alert_${alert.id}`,
    when: when(alert.at),
    title: performance.alertKinds[alert.kind],
    unit: name(alert.unit, alert.unitName),
    detail: joined(
      performance.alertValue(
        formatAlertValue(alert.kind, alert.value),
        formatAlertValue(alert.kind, alert.normal),
      ),
      alert.notified && performance.notified,
    ),
    processes: alert.processes.map(
      (process) =>
        `${process.name} (${process.pid}), ${performance.processUse(formatMemory(process.memory), formatDuration(process.cpuTimeMs))}`,
    ),
    notification: alert.notification,
  };
}

const failed = (operation: TracedOperation) => operation.outcome === 'failed';

function operationEvent(operation: TracedOperation): TracedEvent {
  const { performance } = t.value;
  return {
    key: `performance_operation_${operation.task}_${operation.startedAt}`,
    when: when(operation.startedAt),
    title: failed(operation) ? performance.failed(operation.name) : operation.name,
    unit: name(operation.source, operation.sourceName),
    detail: joined(
      operation.outcome === 'cancelled' && performance.cancelled,
      operation.detail,
      formatDuration(operation.durationMs),
    ),
    notification: operation.notification,
  };
}

/** The anomalies and the operations that failed, the newest first. */
const alerts = computed(() =>
  [
    ...(overview.value?.alerts ?? []).map((alert) => ({ at: alert.at, event: alertEvent(alert) })),
    ...(overview.value?.operations ?? []).filter(failed).map((operation) => ({
      at: operation.startedAt,
      event: operationEvent(operation),
    })),
  ]
    .sort((left, right) => right.at - left.at)
    .map(({ event }) => event),
);

const operations = computed(() =>
  (overview.value?.operations ?? [])
    .filter((operation) => !failed(operation))
    .map((operation) => operationEvent(operation)),
);

</script>

<template>
  <section class="performance_page" :aria-label="t.sections.performance">
    <header class="page_header">
      <h1>{{ t.sections.performance }}</h1>
      <p>{{ t.performance.intro }}</p>
    </header>

    <div class="performance_toolbar surface_card">
      <div class="tracing_switch">
        <NasSwitch
          v-model="tracing"
          :label="t.performance.tracing"
          :disabled="!overview?.available || busy !== null"
          testid="performance_tracing"
        />
        <p class="muted">{{ t.performance.tracingHint }}</p>
      </div>
    </div>

    <p v-if="error" class="alert" role="alert" data-testid="performance_error">
      {{ error }}
      <button type="button" class="action_button" @click="load">{{ t.retry }}</button>
    </p>

    <NasEmptyState
      v-if="idle"
      class="surface_card"
      :title="idle.title"
      :description="idle.description"
      :svg="performanceIcon"
      role="status"
      data-testid="performance_state"
    />

    <template v-if="tracked">
      <p v-if="starting" class="muted" role="status" data-testid="performance_starting">
        {{ t.performance.starting }}
      </p>

      <dl v-if="summary.length" class="summary" data-testid="performance_summary">
        <div v-for="item in summary" :key="item.key" class="surface_card">
          <dt>{{ t.performance.summary[item.key] }}</dt>
          <dd :data-testid="`performance_summary_${item.key}`">{{ item.value }}</dd>
        </div>
      </dl>

      <section class="performance_block" :aria-label="t.performance.unitsTitle">
        <h2>{{ t.performance.unitsTitle }}</h2>
        <UnitTable :units="units.others" :selected="unit" @select="choose($event)" />
      </section>

      <section class="performance_block" :aria-label="t.performance.historyTitle(name(unit))">
        <div class="block_heading">
          <h2 data-testid="performance_history_title">
            {{ t.performance.historyTitle(name(unit)) }}
          </h2>
          <div class="field range_picker">
            <button
              v-if="unit !== 'machine'"
              type="button"
              class="action_button"
              data-testid="performance_history_machine"
              @click="choose('machine')"
            >
              {{ t.performance.resetHistory }}
            </button>
            <select
              v-model="period"
              :aria-label="t.performance.rangeLabel"
              data-testid="performance_range"
            >
              <option
                v-for="item in RANGES"
                :key="item"
                :value="item"
                :disabled="item === 'boot' && !uptimeKnown"
              >
                {{ t.performance.ranges[item] }}
              </option>
            </select>
          </div>
        </div>
        <div class="chart_grid">
          <PerformanceChart :points="history" metric="memory" :range="range" />
          <PerformanceChart :points="history" metric="cpu" :range="range" />
        </div>
      </section>

      <section class="performance_block" :aria-label="t.performance.alertsTitle">
        <h2>{{ t.performance.alertsTitle }}</h2>
        <EventTable
          :events="alerts"
          :columns="[t.performance.alert, t.performance.origin, t.performance.detail]"
          :empty="t.performance.noAlerts"
          testid="performance_alerts"
        />
      </section>

      <section class="performance_block" :aria-label="t.performance.operationsTitle">
        <h2>{{ t.performance.operationsTitle }}</h2>
        <EventTable
          :events="operations"
          :columns="[t.performance.operation, t.performance.origin, t.performance.detail]"
          :empty="t.performance.noOperations"
          testid="performance_operations"
        />
      </section>
    </template>
  </section>
</template>

<style scoped lang="scss">

.performance_page {
  display: grid;
  gap: 20px;
}

.page_header {
  margin-bottom: 0;
}

.performance_toolbar {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 14px 16px;
}

.tracing_switch {
  display: grid;
  gap: 4px;
}

.summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin: 0;

  div {
    padding: 12px 16px;
  }

  dt {
    color: var(--nas-muted);
    font-size: 12px;
  }

  dd {
    margin: 0;
    font-weight: 700;
  }
}

.performance_block {
  display: grid;
  gap: 12px;

  h2 {
    margin: 0;
    font-size: 17px;
  }
}

.block_heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
}

.range_picker {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.chart_grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 10px;
}

</style>
