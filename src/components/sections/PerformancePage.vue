<script setup lang="ts">

import { computed, ref } from 'vue';
import { locale, useI18n } from '@/i18n';
import { usePerformance } from '@/composables/usePerformance';
import type { HistoryRange, PerformanceAlert, PerformanceSettings } from '@/types';
import {
  formatAlertValue,
  formatCpu,
  formatDuration,
  formatMemory,
  machineUnits,
  nameOf,
} from '@/utils/performance';
import { NasSwitch } from '@valeriogc/nas-base-app';

import PerformanceChart from '@/components/performance/PerformanceChart.vue';
import PerformanceSettingsModal from '@/components/performance/PerformanceSettings.vue';
import UnitTable from '@/components/performance/UnitTable.vue';

defineOptions({ name: 'PerformancePage' });

const RANGES: HistoryRange[] = ['day', 'month'];

const { t } = useI18n();
const {
  overview,
  error,
  busy,
  unit,
  range,
  history,
  load,
  choose,
  toggleTracing,
  toggleWatchdog,
  saveSettings,
  clear,
} = usePerformance();

const settingsOpen = ref(false);
const saved = ref(false);

const units = computed(() => machineUnits(overview.value?.units ?? []));
const kinds = computed(() => t.value.performance.kinds);
const name = (id: string) => nameOf(id, overview.value?.units ?? [], kinds.value);

const tracing = computed({
  get: () => overview.value?.service.enabled ?? false,
  set: (enabled: boolean) => void toggleTracing(enabled),
});

const state = computed(() => {
  const current = overview.value;
  if (!current) {
    return '';
  }
  if (!current.available) {
    return t.value.performance.unavailable;
  }
  if (!current.service.enabled) {
    return t.value.performance.off;
  }
  return current.units.length ? '' : t.value.performance.starting;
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

function alertLine(alert: PerformanceAlert) {
  const line = t.value.performance.alertValue(
    formatAlertValue(alert.kind, alert.value),
    formatAlertValue(alert.kind, alert.normal),
  );
  return alert.notified ? `${line} · ${t.value.performance.notified}` : line;
}

async function save(settings: PerformanceSettings) {
  saved.value = await saveSettings(settings);
}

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
      <button
        type="button"
        class="action_button"
        :disabled="!overview"
        data-testid="performance_settings_open"
        @click="settingsOpen = true"
      >
        {{ t.options }}
      </button>
    </div>

    <p v-if="error" class="alert" role="alert" data-testid="performance_error">
      {{ error }}
      <button type="button" class="action_button" @click="load">{{ t.retry }}</button>
    </p>
    <p v-if="state" class="muted performance_state" role="status" data-testid="performance_state">
      {{ state }}
    </p>
    <p v-if="saved" class="muted" role="status" data-testid="performance_saved">
      {{ t.performance.saved }}
    </p>

    <dl v-if="summary.length" class="summary" data-testid="performance_summary">
      <div v-for="item in summary" :key="item.key" class="surface_card">
        <dt>{{ t.performance.summary[item.key] }}</dt>
        <dd :data-testid="`performance_summary_${item.key}`">{{ item.value }}</dd>
      </div>
    </dl>

    <section v-if="overview" class="performance_block" :aria-label="t.performance.unitsTitle">
      <h2>{{ t.performance.unitsTitle }}</h2>
      <UnitTable :units="units.others" :selected="unit" @select="choose($event)" />
    </section>

    <section
      v-if="overview"
      class="performance_block"
      :aria-label="t.performance.historyTitle(name(unit))"
    >
      <div class="block_heading">
        <h2 data-testid="performance_history_title">
          {{ t.performance.historyTitle(name(unit)) }}
        </h2>
        <div class="range_picker" role="group" :aria-label="t.performance.rangeLabel">
          <button
            v-for="item in RANGES"
            :key="item"
            type="button"
            class="action_button"
            :aria-pressed="range === item"
            :data-testid="`performance_range_${item}`"
            @click="choose(unit, item)"
          >
            {{ t.performance.ranges[item] }}
          </button>
          <button
            v-if="unit !== 'machine'"
            type="button"
            class="action_button"
            data-testid="performance_history_machine"
            @click="choose('machine')"
          >
            {{ kinds.machine }}
          </button>
        </div>
      </div>
      <div class="chart_grid">
        <PerformanceChart :points="history" metric="memory" :range="range" />
        <PerformanceChart :points="history" metric="cpu" :range="range" />
      </div>
    </section>

    <section v-if="overview" class="performance_block" :aria-label="t.performance.alertsTitle">
      <h2>{{ t.performance.alertsTitle }}</h2>
      <ul v-if="overview.alerts.length" class="event_list" data-testid="performance_alerts">
        <li
          v-for="alert in overview.alerts"
          :key="alert.id"
          class="surface_card"
          :data-testid="`performance_alert_${alert.id}`"
        >
          <div class="event_heading">
            <strong>{{ t.performance.alertKinds[alert.kind] }} · {{ name(alert.unit) }}</strong>
            <span class="muted">{{ when(alert.at) }}</span>
          </div>
          <p class="muted">
            {{ alertLine(alert) }}
          </p>
          <details v-if="alert.processes.length">
            <summary>{{ t.performance.alertProcesses }}</summary>
            <ul class="event_processes">
              <li v-for="process in alert.processes" :key="process.pid">
                {{ process.name }} ({{ process.pid }}),
                {{
                  t.performance.processUse(
                    formatMemory(process.memory),
                    formatDuration(process.cpuTimeMs),
                  )
                }}
              </li>
            </ul>
          </details>
        </li>
      </ul>
      <p v-else class="muted">{{ t.performance.noAlerts }}</p>
    </section>

    <section v-if="overview" class="performance_block" :aria-label="t.performance.operationsTitle">
      <h2>{{ t.performance.operationsTitle }}</h2>
      <ul v-if="overview.operations.length" class="event_list" data-testid="performance_operations">
        <li v-for="operation in overview.operations" :key="operation.task" class="surface_card">
          <div class="event_heading">
            <strong>{{ operation.name }} · {{ name(operation.source) }}</strong>
            <span class="muted">{{ when(operation.startedAt) }}</span>
          </div>
          <p class="muted">
            {{ formatDuration(operation.durationMs) }} ·
            {{ t.performance.outcomes[operation.outcome] ?? operation.outcome }}
          </p>
        </li>
      </ul>
      <p v-else class="muted">{{ t.performance.noOperations }}</p>
    </section>

    <PerformanceSettingsModal
      v-if="settingsOpen && overview"
      v-model="settingsOpen"
      :overview="overview"
      :busy="busy"
      @save="save"
      @watchdog="toggleWatchdog"
      @clear="clear"
    />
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

  [aria-pressed='true'] {
    border-color: var(--accent);
    color: var(--accent);
  }
}

.chart_grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
  gap: 10px;
}

.event_list {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  list-style: none;

  > li {
    display: grid;
    gap: 4px;
    padding: 12px 16px;
  }
}

.event_heading {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 4px 12px;
}

.event_processes {
  margin: 6px 0 0;
  padding-left: 18px;
  font-size: 13px;
}

</style>
