<script setup lang="ts" generic="T extends string">

interface Option {
  value: T;
  label: string;
}

interface Props {
  options: readonly Option[];
  label: string;
  testid: string;
}

defineProps<Props>();

const model = defineModel<T>({ required: true });

</script>

<template>
  <fieldset class="segmented" :aria-label="label">
    <button
      v-for="option in options"
      :key="option.value"
      type="button"
      :aria-pressed="model === option.value"
      :data-testid="`${testid}_${option.value}`"
      @click="model = option.value"
    >
      {{ option.label }}
    </button>
  </fieldset>
</template>

<style scoped lang="scss">

.segmented {
  display: inline-flex;
  width: fit-content;
  max-width: 100%;
  min-inline-size: 0;
  margin: 0;
  padding: 0;
  border: 1px solid var(--nas-border);
  border-radius: 9px;
  overflow: hidden;

  button {
    padding: 7px 14px;
    border: 0;
    background: var(--nas-surface);
    color: var(--nas-foreground);
    font-size: 13px;

    & + button {
      border-left: 1px solid var(--nas-border);
    }

    &[aria-pressed='true'] {
      background: var(--accent);
      color: #ffffff;
    }
  }
}

</style>
