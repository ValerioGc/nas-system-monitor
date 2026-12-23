<script setup lang="ts">

import { computed } from 'vue';
import { useI18n } from '@/i18n';
import type { ProcessFilter } from '@/types';

import CommonSegmented from '@/components/common/CommonSegmented.vue';

interface Props {
  label: string;
  testid: string;
}

defineProps<Props>();

const filter = defineModel<ProcessFilter>({ required: true });

const FILTERS: ProcessFilter[] = ['all', 'user', 'nas', 'system'];

const { t } = useI18n();

const options = computed(() => FILTERS.map((value) => ({ value, label: t.value.filters[value] })));

</script>

<template>
  <CommonSegmented v-model="filter" :options="options" :label="label" :testid="testid" />
</template>
