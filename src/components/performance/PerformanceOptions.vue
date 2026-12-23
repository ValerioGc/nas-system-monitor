<script setup lang="ts">

import { computed, ref, toRaw, useId, watch } from 'vue';
import { useI18n } from '@/i18n';
import { useSharedPerformance } from '@/composables/usePerformance';
import type { AlertGroup, PerformanceSettings, Thresholds } from '@/types';
import { ALERT_GROUPS, THRESHOLD_FIELDS, unitName } from '@/utils/performance';
import { NasConfirmDialog, NasNumberStepper, NasSwitch } from '@valeriogc/nas-base-app';

import CommonSegmented from '@/components/common/CommonSegmented.vue';

type Tab = AlertGroup | 'apps';

const { t } = useI18n();
const idPrefix = useId();
const { overview, error, busy, toggleWatchdog, saveSettings, clear } = useSharedPerformance();

const copy = (settings: PerformanceSettings) => structuredClone(toRaw(settings));

const draft = ref<PerformanceSettings | null>(null);
const tab = ref<Tab>('memory');
const confirming = ref(false);
const saved = ref(false);
let shown = '';

// The overview is read again every minute: the draft follows only settings that really changed.
watch(
  () => overview.value?.settings,
  (current) => {
    const next = current ? JSON.stringify(current) : '';
    if (next !== shown) {
      shown = next;
      draft.value = current ? copy(current) : null;
    }
  },
  { immediate: true },
);

/** Without the tracing nothing raises an alert, so its settings wait for it. */
const tracing = computed(() =>
  Boolean(overview.value?.available && overview.value.service.enabled),
);
const notifying = computed(() => tracing.value && Boolean(draft.value?.notify));

const tabs = computed(() => [
  ...ALERT_GROUPS.map((value) => ({ value, label: t.value.performance.groups[value] })),
  { value: 'apps' as const, label: t.value.performance.appsTab },
]);

const apps = computed(() =>
  (overview.value?.units ?? [])
    .filter((unit) => unit.kind === 'app')
    .map((unit) => ({ id: unit.id, name: unitName(unit, t.value.performance.kinds) })),
);

const watchdog = computed({
  get: () => overview.value?.watchdog.enabled ?? false,
  set: (enabled: boolean) => void toggleWatchdog(enabled),
});

function fields(group: AlertGroup) {
  return THRESHOLD_FIELDS.filter((field) => field.group === group);
}

function setThreshold(key: keyof Thresholds, value: number) {
  if (draft.value) {
    draft.value.thresholds[key] = value;
  }
}

function excluded(id: string) {
  return draft.value?.excluded.includes(id) ?? false;
}

function setExcluded(id: string, exclude: boolean) {
  if (draft.value) {
    const others = draft.value.excluded.filter((item) => item !== id);
    draft.value.excluded = exclude ? [...others, id] : others;
  }
}

function restoreDefaults() {
  if (overview.value) {
    draft.value = copy(overview.value.defaults);
  }
}

async function save() {
  if (draft.value) {
    saved.value = await saveSettings(copy(draft.value));
  }
}

async function clearHistory() {
  confirming.value = false;
  await clear();
}

</script>

<template>
  <section
    class="performance_options"
    :aria-labelledby="`${idPrefix}_title`"
    data-testid="performance_settings"
  >
    <h3 :id="`${idPrefix}_title`">{{ t.performance.settings }}</h3>

    <p v-if="error" class="alert" role="alert" data-testid="performance_settings_error">
      {{ error }}
    </p>
    <p v-if="!overview || !draft" class="muted">{{ t.loading }}</p>

    <template v-else>
      <div class="setting_block">
        <NasSwitch
          v-model="watchdog"
          :label="t.performance.watchdog"
          :disabled="!overview.available || busy !== null"
          testid="performance_watchdog"
        />
        <p class="muted">{{ t.performance.watchdogHint }}</p>
        <p
          v-if="overview.watchdog.enabled && !overview.watchdog.applied"
          class="muted"
          data-testid="performance_watchdog_pending"
        >
          {{ t.performance.watchdogPending }}
        </p>
      </div>

      <div class="setting_block">
        <NasSwitch
          v-model="draft.notify"
          :label="t.performance.notify"
          :disabled="!tracing"
          testid="performance_notify"
        />
        <p v-if="!tracing" class="muted" data-testid="performance_notify_off">
          {{ t.performance.notifyHint }}
        </p>
      </div>

      <div class="setting_block">
        <CommonSegmented
          v-model="tab"
          :options="tabs"
          :label="t.performance.thresholdsTitle"
          testid="performance_tab"
        />

        <fieldset
          v-if="tab !== 'apps'"
          class="setting_panel"
          :disabled="!tracing"
          :data-testid="`performance_panel_${tab}`"
        >
          <legend class="visually_hidden">{{ t.performance.groups[tab] }}</legend>
          <NasSwitch
            v-model="draft[tab]"
            :label="t.performance.groupNotify[tab]"
            :disabled="!notifying"
            :testid="`performance_group_${tab}`"
          />
          <div v-for="field in fields(tab)" :key="field.key" class="field threshold_row">
            <label :for="`${idPrefix}_${field.key}`">
              {{ t.performance.thresholds[field.key] }}
              <span class="muted">({{ t.performance.thresholdUnits[field.unit] }})</span>
            </label>
            <NasNumberStepper
              :id="`${idPrefix}_${field.key}`"
              :disabled="!tracing"
              :model-value="draft.thresholds[field.key]"
              :min="field.min"
              :max="field.max"
              :testid="`performance_threshold_${field.key}`"
              :increase-label="t.increase"
              :decrease-label="t.decrease"
              @update:model-value="setThreshold(field.key, $event)"
            />
          </div>
        </fieldset>

        <div v-else class="setting_panel" data-testid="performance_panel_apps">
          <p class="muted">{{ t.performance.excludedTitle }}</p>
          <NasSwitch
            v-for="app in apps"
            :key="app.id"
            :model-value="excluded(app.id)"
            :label="app.name"
            :disabled="!tracing"
            :testid="`performance_exclude_${app.id}`"
            @update:model-value="setExcluded(app.id, $event)"
          />
          <p v-if="!apps.length" class="muted">{{ t.performance.noApps }}</p>
        </div>
      </div>

      <p v-if="saved" class="muted" role="status" data-testid="performance_saved">
        {{ t.performance.saved }}
      </p>

      <div class="app_toolbar setting_actions">
        <button
          type="button"
          class="action_button"
          :disabled="busy !== null"
          data-testid="performance_clear"
          @click="confirming = true"
        >
          {{ t.performance.clear }}
        </button>
        <button
          type="button"
          class="action_button"
          :disabled="!tracing"
          data-testid="performance_defaults"
          @click="restoreDefaults"
        >
          {{ t.performance.defaults }}
        </button>
        <button
          type="button"
          class="action_button"
          :disabled="!tracing || busy !== null"
          data-testid="performance_save"
          @click="save"
        >
          {{ t.performance.save }}
        </button>
      </div>
    </template>

    <NasConfirmDialog
      v-if="confirming"
      :title="t.performance.clearTitle"
      :message="t.performance.clearMessage"
      :cancel-label="t.performance.cancel"
      :confirm-label="t.performance.clear"
      testid="performance_clear_dialog"
      confirm-testid="performance_clear_confirm"
      @cancel="confirming = false"
      @confirm="clearHistory"
    />
  </section>
</template>

<style scoped lang="scss">

.performance_options {
  display: grid;
  gap: 20px;

  h3 {
    margin: 0;
    font-size: 15px;
  }
}

.setting_block {
  display: grid;
  gap: 8px;
}

.setting_panel {
  display: grid;
  gap: 10px;
  margin: 0;
  padding: 14px 16px;
  border: 1px solid var(--nas-border);
  border-radius: 9px;
}

.threshold_row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  font-size: 13px;

  .number_stepper {
    flex: none;
    width: 8rem;
  }
}

.setting_actions {
  flex-wrap: wrap;
  justify-content: flex-end;
}

</style>
