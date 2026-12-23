import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PerformancePage from '@/components/sections/PerformancePage.vue';
import { setLocale } from '@/i18n';
import {
  clearHistory,
  readHistory,
  readPerformance,
  savePerformanceSettings,
  setTracing,
  setWatchdog,
} from '@/services/performance';
import { history, overview, settings } from '@/tests/fixtures/performance';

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
  vi.mocked(readPerformance).mockReset().mockResolvedValue(overview());
  vi.mocked(readHistory).mockReset().mockResolvedValue(history());
});
afterEach(() => {
  document.body.innerHTML = '';
});

async function mounted() {
  const wrapper = mount(PerformancePage, { attachTo: document.body });
  await flushPromises();
  return wrapper;
}

it('sums up the machine and lists services, alerts and operations', async () => {
  const wrapper = await mounted();

  expect(wrapper.get('h1').text()).toBe('Prestazioni');
  expect(wrapper.get('[data-testid="performance_summary_memory"]').text()).toBe('3.0 GB / 8.0 GB');
  expect(wrapper.get('[data-testid="performance_summary_peakAll"]').text()).toBe('200 MB');
  expect(wrapper.get('[data-testid="performance_summary_swap"]').text()).toBe('0 MB / 2.0 GB');
  expect(wrapper.find('[data-testid="unit_machine"]').exists()).toBe(false);
  expect(wrapper.find('[data-testid="unit_nas-file-manager"]').exists()).toBe(true);
  expect(wrapper.find('[data-testid="performance_state"]').exists()).toBe(false);

  const growth = wrapper.get('[data-testid="performance_alert_7"]');
  expect(growth.text()).toContain('Memoria in crescita · File');
  expect(growth.text()).toContain('300 MB, riferimento 100 MB · Notificato');
  expect(growth.get('details').text()).toContain('node (412), 280 MB, 1 min di processore');
  expect(wrapper.get('[data-testid="performance_alert_8"]').text()).toContain(
    'Processore del NAS sovraccarico · NAS',
  );
  const operations = wrapper.get('[data-testid="performance_operations"]').text();
  expect(operations).toContain('Copia notturna · nas-backup-manager');
  expect(operations).toContain('2 min · Completata');
  expect(operations).toContain('400 ms · stuck');
});

it('shows the history of the chosen unit and period and goes back to the machine', async () => {
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_history_title"]').text()).toBe('Storico di NAS');
  expect(wrapper.find('[data-testid="performance_history_machine"]').exists()).toBe(false);

  await wrapper.get('[data-testid="unit_show_nas-file-manager"]').trigger('click');
  await flushPromises();
  expect(readHistory).toHaveBeenLastCalledWith('nas-file-manager', 'day');
  expect(wrapper.get('[data-testid="performance_history_title"]').text()).toBe('Storico di File');

  await wrapper.get('[data-testid="performance_range_month"]').trigger('click');
  await flushPromises();
  expect(readHistory).toHaveBeenLastCalledWith('nas-file-manager', 'month');
  expect(wrapper.get('[data-testid="performance_range_month"]').attributes('aria-pressed')).toBe(
    'true',
  );

  await wrapper.get('[data-testid="performance_history_machine"]').trigger('click');
  await flushPromises();
  expect(readHistory).toHaveBeenLastCalledWith('machine', 'month');
});

it('turns the tracing on and says what it waits for', async () => {
  vi.mocked(readPerformance).mockResolvedValue(
    overview({
      service: { enabled: false, running: false },
      units: [],
      alerts: [],
      operations: [],
    }),
  );
  vi.mocked(setTracing).mockResolvedValueOnce({ enabled: true, running: true });
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_state"]').text()).toBe(
    'Tracciamento spento. I dati raccolti in precedenza restano consultabili.',
  );
  expect(wrapper.text()).toContain('Nessun avviso registrato');
  expect(wrapper.text()).toContain('Nessuna operazione registrata');
  expect(wrapper.find('[data-testid="performance_summary"]').exists()).toBe(false);

  await wrapper.get('[data-testid="performance_tracing"]').setValue(true);
  await flushPromises();
  expect(setTracing).toHaveBeenCalledWith(true);
  expect(wrapper.get('[data-testid="performance_state"]').text()).toBe(
    'Tracciamento attivo. I primi valori arrivano entro un minuto.',
  );
});

it('says when the machine cannot trace and lets a failed reading be retried', async () => {
  vi.mocked(readPerformance)
    .mockResolvedValueOnce(overview({ available: false }))
    .mockRejectedValueOnce(new Error('Launcher unavailable'))
    .mockResolvedValue(overview());
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_state"]').text()).toBe(
    'Tracciamento disponibile solo su un NAS installato.',
  );
  expect(wrapper.get('[data-testid="performance_tracing"]').attributes('disabled')).toBeDefined();
});

it('opens the settings, saves them, toggles the watchdog and clears the history', async () => {
  vi.mocked(savePerformanceSettings).mockResolvedValueOnce(settings());
  vi.mocked(setWatchdog).mockResolvedValueOnce({ enabled: true, applied: false });
  vi.mocked(clearHistory).mockResolvedValueOnce(null);
  const wrapper = await mounted();

  await wrapper.get('[data-testid="performance_settings_open"]').trigger('click');
  await wrapper.get('[data-testid="performance_save"]').trigger('click');
  await flushPromises();
  expect(savePerformanceSettings).toHaveBeenCalledWith(settings());
  expect(wrapper.get('[data-testid="performance_saved"]').text()).toBe('Impostazioni salvate');

  await wrapper.get('[data-testid="performance_watchdog"]').setValue(true);
  await flushPromises();
  expect(setWatchdog).toHaveBeenCalledWith(true);
  expect(wrapper.find('[data-testid="performance_watchdog_pending"]').exists()).toBe(true);

  await wrapper.get('[data-testid="performance_clear"]').trigger('click');
  await wrapper.get('[data-testid="performance_clear_confirm"]').trigger('click');
  await flushPromises();
  expect(clearHistory).toHaveBeenCalledOnce();
});

it('shows a refused reading with a retry', async () => {
  vi.mocked(readPerformance)
    .mockRejectedValueOnce(new Error('Launcher unavailable'))
    .mockResolvedValue(overview());
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_error"]').text()).toContain(
    'Il launcher non risponde.',
  );
  expect(wrapper.get('[data-testid="performance_settings_open"]').attributes('disabled')).toBe('');

  await wrapper.get('[data-testid="performance_error"] button').trigger('click');
  await flushPromises();
  expect(wrapper.find('[data-testid="performance_error"]').exists()).toBe(false);
});
