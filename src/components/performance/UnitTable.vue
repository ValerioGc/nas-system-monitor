<script setup lang="ts">

import { computed, ref } from 'vue';
import { useI18n } from '@/i18n';
import type { TracedUnit } from '@/types';
import { formatCpu, formatDuration, formatMemory, unitName } from '@/utils/performance';

interface Props {
  units: TracedUnit[];
  selected: string;
}

const props = defineProps<Props>();

const emit = defineEmits<{ select: [unit: string] }>();

type Column = 'name' | 'memory' | 'peakDay' | 'peakAll' | 'cpu' | 'restarts' | 'response';

const COLUMNS: Column[] = ['name', 'memory', 'peakDay', 'peakAll', 'cpu', 'restarts', 'response'];

const { t } = useI18n();
const sortBy = ref<Column>('memory');
const descending = ref(true);

function name(unit: TracedUnit) {
  return unitName(unit, t.value.performance.kinds);
}

function value(unit: TracedUnit, column: Column): number | string {
  switch (column) {
    case 'name':
      return name(unit);
    case 'peakDay':
      return unit.peakDay?.value ?? 0;
    case 'peakAll':
      return unit.peakAll.value;
    case 'response':
      return unit.requests?.averageMs ?? unit.responseMs ?? -1;
    default:
      return unit[column];
  }
}

const rows = computed(() => {
  const direction = descending.value ? -1 : 1;
  return [...props.units].sort((left, right) => {
    const a = value(left, sortBy.value);
    const b = value(right, sortBy.value);
    const order =
      typeof a === 'number' && typeof b === 'number' ? a - b : String(a).localeCompare(String(b));
    return order * direction || left.id.localeCompare(right.id);
  });
});

function sort(column: Column) {
  if (sortBy.value === column) {
    descending.value = !descending.value;
  } else {
    sortBy.value = column;
    descending.value = column !== 'name';
  }
}

function sorted(column: Column) {
  if (sortBy.value !== column) {
    return 'none';
  }
  return descending.value ? 'descending' : 'ascending';
}

function cell(unit: TracedUnit, column: Column) {
  switch (column) {
    case 'name':
      return name(unit);
    case 'memory':
      return formatMemory(unit.memory);
    case 'peakDay':
      return unit.peakDay ? formatMemory(unit.peakDay.value) : '-';
    case 'peakAll':
      return formatMemory(unit.peakAll.value);
    case 'cpu':
      return formatCpu(unit.cpu);
    case 'restarts':
      return String(unit.restarts);
    case 'response': {
      const ms = unit.requests?.averageMs ?? unit.responseMs;
      return ms === null || ms === undefined ? '-' : formatDuration(ms);
    }
  }
}

</script>

<template>
  <div class="unit_table surface_card" data-testid="unit_table">
    <table>
      <thead>
        <tr>
          <th
            v-for="column in COLUMNS"
            :key="column"
            :class="`column_${column}`"
            :aria-sort="sorted(column)"
          >
            <button type="button" :data-testid="`unit_sort_${column}`" @click="sort(column)">
              {{ t.performance.columns[column] }}
            </button>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="unit in rows"
          :key="unit.id"
          :class="{ selected: unit.id === selected }"
          :title="t.performance.showHistory(name(unit))"
          :data-testid="`unit_${unit.id}`"
          @click="emit('select', unit.id)"
        >
          <td v-for="column in COLUMNS" :key="column" :class="`column_${column}`">
            <button
              v-if="column === 'name'"
              type="button"
              class="unit_name"
              :aria-pressed="unit.id === selected"
              :data-testid="`unit_show_${unit.id}`"
            >
              {{ cell(unit, column) }}
            </button>
            <template v-else>{{ cell(unit, column) }}</template>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!units.length" class="muted unit_empty">{{ t.performance.noUnits }}</p>
  </div>
</template>

<style scoped lang="scss">

.unit_table {
  padding: 4px 0;
  overflow-x: auto;
}

table {
  width: 100%;
  border-collapse: collapse;
}

th,
td {
  padding: 9px 12px;
  font-size: 13px;
  text-align: right;
  white-space: nowrap;
}

th button {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--nas-muted);
  font-size: 11px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

th[aria-sort='ascending'] button::after {
  content: ' ↑';
}

th[aria-sort='descending'] button::after {
  content: ' ↓';
}

.column_name {
  text-align: left;
}

tbody tr {
  cursor: pointer;

  &:hover {
    background: var(--nas-hover);
  }

  &.selected {
    box-shadow: inset 3px 0 var(--accent);
  }
}

.unit_name {
  padding: 0;
  border: 0;
  background: transparent;
  color: var(--nas-foreground);
  font-weight: 650;
  text-align: left;
}

.unit_empty {
  padding: 16px;
  text-align: center;
}

</style>
