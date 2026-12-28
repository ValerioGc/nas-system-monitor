import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PerformanceOptions from '@/components/performance/PerformanceOptions.vue';
import { setLocale } from '@/i18n';
import {
  clearHistory,
  readHistory,
  readPerformance,
  savePerformanceSettings,
  setWatchdog,
} from '@/services/performance';
import { history, overview, settings } from '@/tests/fixtures/performance';
import type { PerformanceSettings } from '@/types';

vi.mock('@/services/performance', () => ({
  clearHistory: vi.fn(),
  readHistory: vi.fn(),
  readPerformance: vi.fn(),
  savePerformanceSettings: vi.fn(),
  setTracing: vi.fn(),
  setWatchdog: vi.fn(),
}));

beforeEach(() => {
  setLocale('it');
  vi.useRealTimers();
  vi.mocked(readPerformance).mockReset().mockResolvedValue(overview());
  vi.mocked(readHistory).mockReset().mockResolvedValue(history());
  vi.mocked(savePerformanceSettings)
    .mockReset()
    .mockImplementation((value: PerformanceSettings) => Promise.resolve(value));
});
afterEach(() => {
  document.body.innerHTML = '';
});

async function mounted() {
  const wrapper = mount(PerformanceOptions, { attachTo: document.body });
  await flushPromises();
  return wrapper;
}

function saved() {
  return vi.mocked(savePerformanceSettings).mock.calls.map(([value]) => value);
}

it('shows one category at a time and the excluded applications in a tab of their own', async () => {
  const wrapper = await mounted();
  const tabs = wrapper.findAll('[data-testid^="performance_tab_"]');
  expect(tabs.map((tab) => tab.text())).toEqual([
    'Memoria',
    'Processore',
    'Richieste',
    'Operazioni',
    'Applicazioni',
  ]);
  expect(wrapper.find('[data-testid="performance_threshold_growthHours"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="performance_threshold_unitCpuPercent"]').exists()).toBe(false);

  await wrapper.get('[data-testid="performance_tab_cpu"]').trigger('click');
  expect(wrapper.get('[data-testid="performance_tab_cpu"]').attributes('aria-pressed')).toBe(
    'true',
  );
  expect(wrapper.get('[data-testid="performance_panel_cpu"]').text()).toContain(
    'Notifiche sul processore',
  );
  expect(wrapper.find('[data-testid="performance_threshold_growthHours"]').exists()).toBe(false);

  await wrapper.get('[data-testid="performance_tab_apps"]').trigger('click');
  expect(wrapper.get('[data-testid="performance_panel_apps"]').text()).toContain(
    'Applicazioni escluse dagli avvisi',
  );
});

it('saves notifications, thresholds and excluded applications together', async () => {
  const wrapper = await mounted();

  await wrapper.get('[data-testid="performance_tab_cpu"]').trigger('click');
  await wrapper.get('[data-testid="performance_group_cpu"]').setValue(false);
  await wrapper.get('[data-testid="performance_tab_requests"]').trigger('click');
  await wrapper.get('[data-testid="performance_threshold_slowRequestMs"]').setValue('3000');
  await wrapper.get('[data-testid="performance_tab_apps"]').trigger('click');
  await wrapper.get('[data-testid="performance_exclude_nas-file-manager"]').setValue(true);
  await wrapper.get('[data-testid="performance_save"]').trigger('click');
  await flushPromises();

  const [first] = saved();
  expect(first?.cpu).toBe(false);
  expect(first?.thresholds.slowRequestMs).toBe(3000);
  expect(first?.excluded).toEqual(['nas-file-manager']);
  expect(wrapper.get('[data-testid="performance_saved"]').text()).toBe('Impostazioni salvate');

  await wrapper.get('[data-testid="performance_exclude_nas-file-manager"]').setValue(false);
  await wrapper.get('[data-testid="performance_defaults"]').trigger('click');
  await wrapper.get('[data-testid="performance_save"]').trigger('click');
  await flushPromises();
  expect(saved()[1]).toEqual(settings());
});

it('turns the categories off with the notifications, and everything off without the tracing', async () => {
  const wrapper = await mounted();
  await wrapper.get('[data-testid="performance_notify"]').setValue(false);
  expect(
    wrapper.get('[data-testid="performance_group_memory"]').attributes('disabled'),
  ).toBeDefined();
  wrapper.unmount();

  vi.mocked(readPerformance).mockResolvedValue(
    overview({ service: { enabled: false, running: false } }),
  );
  const off = await mounted();
  expect(off.get('[data-testid="performance_notify"]').attributes('disabled')).toBeDefined();
  expect(off.get('[data-testid="performance_notify_off"]').text()).toBe(
    'Disponibili solo con il tracciamento attivo.',
  );
  expect(off.get('[data-testid="performance_panel_memory"]').attributes('disabled')).toBeDefined();
  expect(off.get('[data-testid="performance_save"]').attributes('disabled')).toBeDefined();
  expect(off.get('[data-testid="performance_watchdog"]').attributes('disabled')).toBeUndefined();
});

it('asks for the watchdog at once, described without technical details', async () => {
  vi.mocked(setWatchdog).mockResolvedValueOnce({ enabled: true, applied: false });
  const wrapper = await mounted();
  expect(wrapper.text()).toContain('Riavvio di launcher e gateway quando non rispondono.');
  expect(wrapper.text()).not.toContain('systemctl');

  await wrapper.get('[data-testid="performance_watchdog"]').setValue(true);
  await flushPromises();
  expect(setWatchdog).toHaveBeenCalledWith(true);
  expect(wrapper.get('[data-testid="performance_watchdog_pending"]').text()).toBe(
    'Attivo dal prossimo avvio dei servizi.',
  );
  wrapper.unmount();

  vi.mocked(readPerformance).mockResolvedValue(overview({ available: false, units: [] }));
  const unavailable = await mounted();
  expect(
    unavailable.get('[data-testid="performance_watchdog"]').attributes('disabled'),
  ).toBeDefined();
  await unavailable.get('[data-testid="performance_tab_apps"]').trigger('click');
  expect(unavailable.text()).toContain('Nessuna applicazione tracciata');
});

it('clears the history only after the confirmation', async () => {
  vi.mocked(clearHistory).mockResolvedValue(null);
  const wrapper = await mounted();
  await wrapper.get('[data-testid="performance_clear"]').trigger('click');
  expect(wrapper.get('[data-testid="performance_clear_dialog"]').text()).toContain(
    'Cancellare lo storico?',
  );
  await wrapper.get('[data-testid="performance_clear_dialog"] button').trigger('click');
  expect(clearHistory).not.toHaveBeenCalled();

  await wrapper.get('[data-testid="performance_clear"]').trigger('click');
  await wrapper.get('[data-testid="performance_clear_confirm"]').trigger('click');
  await flushPromises();
  expect(clearHistory).toHaveBeenCalledOnce();
  expect(wrapper.find('[data-testid="performance_clear_dialog"]').exists()).toBe(false);
});

it('keeps the draft while the same settings are read again and follows a real change', async () => {
  vi.useFakeTimers();
  const wrapper = await mounted();
  await wrapper.get('[data-testid="performance_notify"]').setValue(false);

  await vi.advanceTimersByTimeAsync(60000);
  expect(readPerformance).toHaveBeenCalledTimes(2);
  expect(
    (wrapper.get('[data-testid="performance_notify"]').element as HTMLInputElement).checked,
  ).toBe(false);

  vi.mocked(readPerformance).mockResolvedValue(
    overview({ settings: { ...settings(), notify: false, cpu: false } }),
  );
  await vi.advanceTimersByTimeAsync(60000);
  await wrapper.get('[data-testid="performance_save"]').trigger('click');
  await flushPromises();
  expect(saved()[0]?.cpu).toBe(false);
  vi.useRealTimers();
});

it('says why the settings cannot be read', async () => {
  vi.mocked(readPerformance).mockRejectedValue(new Error('Launcher unavailable'));
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_settings_error"]').text()).toContain(
    'Il launcher non risponde.',
  );
  expect(wrapper.text()).toContain('Caricamento in corso');
});
