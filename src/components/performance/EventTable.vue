<script setup lang="ts">

import { useI18n } from '@/i18n';
import { shell } from '@/services/nasShell';
import type { TracedEvent } from '@/types';

import { NasIcon } from '@valeriogc/nas-base-app';

import searchIcon from '@/assets/icons/search.svg?url';

interface Props {
  events: TracedEvent[];
  columns: [what: string, unit: string, detail: string];
  empty: string;
  testid: string;
}

const props = defineProps<Props>();

const LOG_MANAGER = 'nas-log-manager';

const { t } = useI18n();

function openLog(notification: string) {
  shell.openApp(LOG_MANAGER, `?notification=${encodeURIComponent(notification)}`);
}

</script>

<template>
  <div
    v-if="props.events.length"
    class="event_table surface_card"
    role="region"
    :aria-label="props.columns[0]"
    :data-testid="props.testid"
  >
    <table>
      <thead>
        <tr>
          <th>{{ t.performance.when }}</th>
          <th v-for="column in props.columns" :key="column">{{ column }}</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="event in props.events" :key="event.key" :data-testid="event.key">
          <td class="event_when">{{ event.when }}</td>
          <td>{{ event.title }}</td>
          <td>{{ event.unit }}</td>
          <td>
            <div class="event_detail">
              <div class="event_text">
                <span :title="event.detail">{{ event.detail }}</span>
                <details v-if="event.processes?.length">
                  <summary>{{ t.performance.alertProcesses }}</summary>
                  <ul>
                    <li v-for="process in event.processes" :key="process">{{ process }}</li>
                  </ul>
                </details>
              </div>
              <button
                v-if="event.notification"
                type="button"
                class="icon_button event_log"
                :title="t.performance.openLog"
                :aria-label="`${t.performance.openLog}, ${event.title}`"
                @click="openLog(event.notification)"
              >
                <NasIcon :svg="searchIcon" />
              </button>
            </div>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else class="muted">{{ props.empty }}</p>
</template>

<style scoped lang="scss">

.event_table {
  max-height: 320px;
  overflow: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: 9px 12px;
  font-size: 13px;
  text-align: left;
  vertical-align: top;
}

th {
  position: sticky;
  top: 0;
  background: var(--nas-surface);
  color: var(--nas-muted);
  font-size: 11px;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

tbody tr:hover {
  background: var(--nas-hover);
}

.event_when {
  white-space: nowrap;
}

.event_detail {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 8px;
  min-width: 220px;
}

.event_text {
  min-width: 0;

  > span {
    display: -webkit-box;
    overflow: hidden;
    overflow-wrap: anywhere;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
  }

  ul {
    margin: 6px 0 0;
    padding-left: 18px;
  }
}

// As tall as a line of text, so that the rows keep their height.
.event_log {
  flex: none;
  margin: -7px 0;
}

</style>
