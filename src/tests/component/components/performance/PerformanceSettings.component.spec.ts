import { mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it } from 'vitest';
import PerformanceSettings from '@/components/performance/PerformanceSettings.vue';
import { setLocale } from '@/i18n';
import { overview, settings } from '@/tests/fixtures/performance';
import type { PerformanceOverview, PerformanceSettings as Settings } from '@/types';

beforeEach(() => setLocale('it'));
afterEach(() => {
  document.body.innerHTML = '';
});

function mounted(current: PerformanceOverview = overview(), busy: 'tracing' | null = null) {
  return mount(PerformanceSettings, {
    props: { modelValue: true, overview: current, busy },
    attachTo: document.body,
  });
}

function saves(wrapper: ReturnType<typeof mounted>) {
  return (wrapper.emitted<[Settings]>('save') ?? []).map(([value]) => value);
}

it('changes notifications, thresholds and excluded applications and saves them together', async () => {
  const wrapper = mounted();

  await wrapper.get('[data-testid="performance_group_cpu"]').setValue(false);
  await wrapper.get('[data-testid="performance_threshold_slowRequestMs"]').setValue('3000');
  await wrapper.get('[data-testid="performance_exclude_nas-file-manager"]').setValue(true);
  await wrapper.get('[data-testid="performance_save"]').trigger('click');

  const [saved] = saves(wrapper);
  expect(saved?.cpu).toBe(false);
  expect(saved?.thresholds.slowRequestMs).toBe(3000);
  expect(saved?.excluded).toEqual(['nas-file-manager']);

  await wrapper.get('[data-testid="performance_exclude_nas-file-manager"]').setValue(false);
  await wrapper.get('[data-testid="performance_defaults"]').trigger('click');
  await wrapper.get('[data-testid="performance_save"]').trigger('click');
  expect(saves(wrapper)[1]).toEqual(settings());
});

it('turns the groups off with the notifications, and everything off without the tracing', async () => {
  const wrapper = mounted();
  await wrapper.get('[data-testid="performance_notify"]').setValue(false);
  expect(
    wrapper.get('[data-testid="performance_group_memory"]').attributes('disabled'),
  ).toBeDefined();

  const off = mounted(overview({ service: { enabled: false, running: false } }));
  expect(off.get('[data-testid="performance_notify"]').attributes('disabled')).toBeDefined();
  expect(off.get('[data-testid="performance_notify_off"]').text()).toBe(
    'Disponibili solo con il tracciamento attivo.',
  );
  expect(
    off.get('[data-testid="performance_threshold_growthHours"]').attributes('disabled'),
  ).toBeDefined();
  expect(off.get('[data-testid="performance_save"]').attributes('disabled')).toBeDefined();
  expect(off.get('[data-testid="performance_watchdog"]').attributes('disabled')).toBeUndefined();
});

it('asks for the watchdog at once and says it waits for the next start', async () => {
  const wrapper = mounted(overview({ watchdog: { enabled: true, applied: false } }));
  expect(wrapper.find('[data-testid="performance_watchdog_pending"]').exists()).toBe(true);
  await wrapper.get('[data-testid="performance_watchdog"]').setValue(false);
  expect(wrapper.emitted('watchdog')).toEqual([[false]]);

  const unavailable = mounted(overview({ available: false, units: [] }));
  expect(
    unavailable.get('[data-testid="performance_watchdog"]').attributes('disabled'),
  ).toBeDefined();
  expect(unavailable.text()).toContain('Nessuna applicazione tracciata');
});

it('clears the history only after the confirmation', async () => {
  const wrapper = mounted();
  await wrapper.get('[data-testid="performance_clear"]').trigger('click');
  expect(wrapper.get('[data-testid="performance_clear_dialog"]').text()).toContain(
    'Cancellare lo storico?',
  );
  await wrapper.get('[data-testid="performance_clear_confirm"]').trigger('click');
  expect(wrapper.emitted('clear')).toHaveLength(1);
  expect(wrapper.find('[data-testid="performance_clear_dialog"]').exists()).toBe(false);

  await wrapper.get('[data-testid="performance_clear"]').trigger('click');
  await wrapper.get('[data-testid="performance_clear_dialog"] button').trigger('click');
  expect(wrapper.emitted('clear')).toHaveLength(1);
});

it('takes the saved settings when they change', async () => {
  const wrapper = mounted();
  await wrapper.setProps({ overview: overview({ settings: { ...settings(), cpu: false } }) });
  await wrapper.get('[data-testid="performance_save"]').trigger('click');
  expect(saves(wrapper)[0]?.cpu).toBe(false);
});
