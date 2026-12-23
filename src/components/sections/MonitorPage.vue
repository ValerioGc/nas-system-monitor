<script setup lang="ts">

import { computed, ref, watch } from 'vue';
import { useI18n } from '@/i18n';
import { usePreferences, WIDGET_SENSOR_LIMIT } from '@/composables/usePreferences';
import { notifyNasShell, readSmart } from '@/services/nasShell';
import type { DiskReading, Sensor, SensorGroup, SystemMetrics } from '@/types';
import {
  disksWithoutTemperature,
  failedReading,
  GROUPS,
  inGroup,
  readingOf,
} from '@/utils/sensors';
import { NasIcon, type NotificationTone } from '@valeriogc/nas-base-app';

import SensorCard from '@/components/monitor/SensorCard.vue';

import cpu from '@/assets/icons/cpu.svg?url';
import board from '@/assets/icons/board.svg?url';
import disk from '@/assets/icons/disk.svg?url';
import gpu from '@/assets/icons/gpu.svg?url';
import ram from '@/assets/icons/ram.svg?url';

const GROUP_ICONS: Record<SensorGroup, string> = { cpu, gpu, ram, disk, board };

interface Props {
  sensors: Sensor[];
  metrics: SystemMetrics | null;
}

const props = defineProps<Props>();

const { t } = useI18n();
const { preferences, toggleSensor } = usePreferences();

const full = computed(() => preferences.value.widgetSensors.length >= WIDGET_SENSOR_LIMIT);

const unread = computed(() => disksWithoutTemperature(props.sensors));
const readings = ref<Record<string, DiskReading>>({});
const reading = ref(false);

const smartCards = computed(() =>
  unread.value.flatMap(({ name, device }) => {
    const found = readings.value[name];
    return found?.state === 'temperature'
      ? [
          {
            id: `disk-${name}-smart`,
            group: 'disk' as const,
            device,
            label: 'smart',
            metric: 'temperature' as const,
            value: found.celsius,
          },
        ]
      : [];
  }),
);

const NOTICE_TONES: Record<Exclude<DiskReading['state'], 'temperature'>, NotificationTone> = {
  failed: 'error',
  missing: 'warning',
  standby: 'info',
};

/**
 * One notification for each outcome without degrees, naming every disk it concerns. The reading
 * made on opening reports only the failures.
 */
function notifyUnread(disks: { name: string; device: string }[], automatic: boolean) {
  const notices = new Map<
    string,
    { tone: NotificationTone; title: string; detail: (disks: string) => string; devices: string[] }
  >();
  for (const { name, device } of disks) {
    const found = readings.value[name];
    if (!found || found.state === 'temperature' || (automatic && found.state !== 'failed')) {
      continue;
    }
    const key = found.state === 'failed' ? found.cause : found.state;
    const notice = notices.get(key) ?? {
      tone: NOTICE_TONES[found.state],
      title: t.value.diskNotices[found.state],
      detail: t.value.diskNoticeDetails[key],
      devices: [],
    };
    notice.devices.push(device);
    notices.set(key, notice);
  }
  for (const { tone, title, detail, devices } of notices.values()) {
    notifyNasShell(title, detail(devices.join(', ')), tone);
  }
}

async function readingFor(name: string): Promise<DiskReading> {
  try {
    return readingOf(await readSmart(name));
  } catch (cause) {
    return failedReading(cause);
  }
}

/**
 * Reads the disks one after the other, since the launcher serves one S.M.A.R.T. request at a
 * time, and shows each temperature as soon as it arrives.
 */
async function readTemperatures(automatic: boolean) {
  reading.value = true;
  const disks = unread.value;
  for (const { name } of disks) {
    readings.value = { ...readings.value, [name]: await readingFor(name) };
  }
  reading.value = false;
  notifyUnread(disks, automatic);
}

let readOnOpening = false;
watch(
  unread,
  (disks) => {
    if (disks.length && !readOnOpening) {
      readOnOpening = true;
      void readTemperatures(true);
    }
  },
  { immediate: true },
);

const summary = computed(() => {
  const machine = props.metrics;
  if (!machine) {
    return [];
  }
  const days = Math.floor(machine.uptime / 86400);
  const hours = Math.floor((machine.uptime % 86400) / 3600);
  return [
    { key: 'cores', value: String(machine.physicalCores ?? '-') },
    { key: 'threads', value: String(machine.cores) },
    { key: 'ram', value: `${machine.ram} / ${machine.ramTotal} GB` },
    {
      key: 'uptime',
      value: days > 0 ? t.value.durationDays(days, hours) : t.value.durationHours(hours),
    },
  ] as const;
});

</script>

<template>
  <section :aria-label="t.sections.monitor">
    <header class="page_header">
      <h1>{{ t.sections.monitor }}</h1>
      <p>{{ t.monitorIntro }}</p>
      <p class="widget_count" data-testid="widget_count">
        {{ t.widgetCount(preferences.widgetSensors.length) }}
      </p>
    </header>

    <dl v-if="summary.length" class="summary" data-testid="summary">
      <div v-for="item in summary" :key="item.key" class="surface_card">
        <dt>{{ t.summary[item.key] }}</dt>
        <dd :data-testid="`summary_${item.key}`">{{ item.value }}</dd>
      </div>
    </dl>

    <section
      v-for="group in GROUPS"
      :key="group"
      class="sensor_group"
      :aria-label="t.groups[group]"
      :data-testid="`group_${group}`"
    >
      <div class="group_heading">
        <h2><NasIcon :svg="GROUP_ICONS[group]" /> {{ t.groups[group] }}</h2>
        <button
          v-if="group === 'disk' && unread.length"
          type="button"
          class="action_button"
          :disabled="reading"
          :title="t.readTemperaturesHint"
          data-testid="disk_read_temperatures"
          @click="readTemperatures(false)"
        >
          {{ reading ? t.readingTemperatures : t.readTemperatures }}
        </button>
      </div>
      <div v-if="inGroup(sensors, group).length" class="sensor_grid">
        <SensorCard
          v-for="sensor in inGroup(sensors, group)"
          :key="sensor.id"
          :sensor="sensor"
          :pinned="preferences.widgetSensors.includes(sensor.id)"
          :full="full"
          @toggle="toggleSensor(sensor.id)"
        />
        <template v-if="group === 'disk'">
          <SensorCard v-for="sensor in smartCards" :key="sensor.id" :sensor="sensor" />
        </template>
      </div>
      <p v-else class="muted sensor_none">{{ t.noSensors }}</p>
    </section>
  </section>
</template>

<style scoped lang="scss">

.widget_count {
  font-size: 13px;
}

.summary {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
  margin: 0 0 28px;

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

.sensor_group {
  margin-bottom: 28px;

  h2 {
    --app-icon-size: 20px;
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    font-size: 17px;
  }
}

.group_heading {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 8px 12px;
  margin: 0 0 12px;
}

.sensor_grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(220px, 1fr));
  gap: 10px;
}

.sensor_none {
  padding: 4px 0;
}

</style>
