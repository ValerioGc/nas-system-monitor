<script setup lang="ts">

import { computed, ref, toRaw, useId, watch } from 'vue';
import { useI18n } from '@/i18n';
import type { PerformanceAction } from '@/composables/usePerformance';
import type { AlertGroup, PerformanceOverview, PerformanceSettings, Thresholds } from '@/types';
import { ALERT_GROUPS, THRESHOLD_FIELDS, unitName } from '@/utils/performance';
import { NasConfirmDialog, NasNumberStepper, NasSwitch } from '@valeriogc/nas-base-app';

import CommonModal from '@/components/common/CommonModal.vue';

interface Props {
  overview: PerformanceOverview;
  busy: PerformanceAction | null;
}

const props = defineProps<Props>();

const open = defineModel<boolean>({ required: true });

const emit = defineEmits<{
  save: [settings: PerformanceSettings];
  watchdog: [enabled: boolean];
  clear: [];
}>();

const { t } = useI18n();
const idPrefix = useId();

const copy = (settings: PerformanceSettings) => structuredClone(toRaw(settings));

const draft = ref<PerformanceSettings>(copy(props.overview.settings));
const confirming = ref(false);

watch(
  () => props.overview.settings,
  (saved) => {
    draft.value = copy(saved);
  },
);

/** Without the tracing nothing raises an alert, so its settings wait for it. */
const tracing = computed(() => props.overview.available && props.overview.service.enabled);
const notifying = computed(() => tracing.value && draft.value.notify);

const apps = computed(() =>
  props.overview.units
    .filter((unit) => unit.kind === 'app')
    .map((unit) => ({ id: unit.id, name: unitName(unit, t.value.performance.kinds) })),
);

const watchdog = computed({
  get: () => props.overview.watchdog.enabled,
  set: (enabled: boolean) => emit('watchdog', enabled),
});

function fields(group: AlertGroup) {
  return THRESHOLD_FIELDS.filter((field) => field.group === group);
}

function setThreshold(key: keyof Thresholds, value: number) {
  draft.value.thresholds[key] = value;
}

function excluded(id: string) {
  return draft.value.excluded.includes(id);
}

function setExcluded(id: string, exclude: boolean) {
  const others = draft.value.excluded.filter((item) => item !== id);
  draft.value.excluded = exclude ? [...others, id] : others;
}

function restoreDefaults() {
  draft.value = copy(props.overview.defaults);
}

function clear() {
  confirming.value = false;
  emit('clear');
}

</script>

<template>
  <CommonModal v-model="open" :title="t.performance.settings">
    <div class="performance_settings" data-testid="performance_settings">
      <section class="setting_block">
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
        <p class="muted setting_command">{{ t.performance.watchdogOff }}</p>
      </section>

      <section class="setting_block">
        <NasSwitch
          v-model="draft.notify"
          :label="t.performance.notify"
          :disabled="!tracing"
          testid="performance_notify"
        />
        <p v-if="!tracing" class="muted" data-testid="performance_notify_off">
          {{ t.performance.notifyHint }}
        </p>
        <div class="setting_groups">
          <NasSwitch
            v-for="group in ALERT_GROUPS"
            :key="group"
            v-model="draft[group]"
            :label="t.performance.groups[group]"
            :disabled="!notifying"
            :testid="`performance_group_${group}`"
          />
        </div>
      </section>

      <section class="setting_block">
        <h3>{{ t.performance.thresholdsTitle }}</h3>
        <fieldset
          v-for="group in ALERT_GROUPS"
          :key="group"
          class="setting_thresholds"
          :disabled="!tracing"
        >
          <legend>{{ t.performance.groups[group] }}</legend>
          <div v-for="field in fields(group)" :key="field.key" class="field threshold_row">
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
      </section>

      <section class="setting_block">
        <h3>{{ t.performance.excludedTitle }}</h3>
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
      </section>
    </div>

    <template #footer>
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
        @click="emit('save', draft)"
      >
        {{ t.performance.save }}
      </button>
    </template>
  </CommonModal>

  <NasConfirmDialog
    v-if="confirming"
    :title="t.performance.clearTitle"
    :message="t.performance.clearMessage"
    :cancel-label="t.performance.cancel"
    :confirm-label="t.performance.clear"
    testid="performance_clear_dialog"
    confirm-testid="performance_clear_confirm"
    @cancel="confirming = false"
    @confirm="clear"
  />
</template>

<style scoped lang="scss">

.performance_settings {
  display: grid;
  gap: 24px;
}

.setting_block {
  display: grid;
  gap: 8px;

  h3 {
    margin: 0;
    font-size: 15px;
  }
}

.setting_command {
  overflow-wrap: anywhere;
}

.setting_groups {
  display: grid;
  gap: 8px;
  padding-left: 12px;
}

.setting_thresholds {
  display: grid;
  gap: 8px;
  margin: 0;
  padding: 0;
  border: 0;

  legend {
    margin-bottom: 4px;
    color: var(--nas-muted);
    font-size: 13px;
  }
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

</style>
