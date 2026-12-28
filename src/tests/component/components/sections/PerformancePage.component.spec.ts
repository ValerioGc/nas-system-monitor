import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import PerformancePage from '@/components/sections/PerformancePage.vue';
import { setLocale } from '@/i18n';
import { shell } from '@/services/nasShell';
import { readHistory, readPerformance, setTracing } from '@/services/performance';
import { history, overview } from '@/tests/fixtures/performance';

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
  expect(growth.findAll('td')[1]?.text()).toBe('Memoria in crescita');
  expect(growth.findAll('td')[2]?.text()).toBe('File');
  expect(growth.text()).toContain('300 MB, riferimento 100 MB · Notificato');
  expect(growth.get('details').text()).toContain('node (412), 280 MB, 1 min di processore');
  expect(wrapper.get('[data-testid="performance_alert_8"]').text()).toContain(
    'Processore del NAS sovraccarico',
  );
  const operations = wrapper.get('[data-testid="performance_operations"]').text();
  expect(operations).toContain('Backup');
  expect(operations).toContain('12 file · 2 min');
  expect(operations).toContain('Annullata · 400 ms');
  expect(operations).not.toContain('Musica');
});

it('shows a failed operation among the alerts and opens its log', async () => {
  const openApp = vi.spyOn(shell, 'openApp').mockReturnValue(true);
  const wrapper = await mounted();
  const rows = wrapper.findAll('[data-testid="performance_alerts"] tbody tr');
  expect(rows).toHaveLength(3);
  expect(rows[0]?.text()).toContain('Operazione non riuscita, Musica');
  expect(rows[0]?.text()).toContain('Gestore applicazioni');
  expect(rows[0]?.text()).toContain('Spazio esaurito · 7 min');
  expect(rows[1]?.find('button').exists()).toBe(false);

  await rows[0]?.get('button').trigger('click');
  expect(openApp).toHaveBeenCalledWith('nas-log-manager', '?notification=31');
});

it('shows the history of the chosen unit and period and goes back to the machine', async () => {
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_history_title"]').text()).toBe('Storico di NAS');
  expect(wrapper.find('[data-testid="performance_history_machine"]').exists()).toBe(false);

  await wrapper.get('[data-testid="unit_show_nas-file-manager"]').trigger('click');
  await flushPromises();
  expect(readHistory).toHaveBeenLastCalledWith('nas-file-manager', 'day');
  expect(wrapper.get('[data-testid="performance_history_title"]').text()).toBe('Storico di File');

  const period = wrapper.get<HTMLSelectElement>('[data-testid="performance_range"]');
  expect(period.findAll('option').map((option) => option.text())).toEqual([
    'Ultima ora',
    'Ultime 6 ore',
    'Ultime 12 ore',
    'Ultime 24 ore',
    'Dall’accensione',
  ]);
  expect(period.findAll('option')[4]?.attributes('disabled')).toBeDefined();
  await period.setValue('sixHours');
  await flushPromises();
  expect(readHistory).toHaveBeenCalledTimes(3);
  expect(period.element.value).toBe('sixHours');

  expect(wrapper.get('[data-testid="performance_history_machine"]').text()).toBe('Reimposta');
  await wrapper.get('[data-testid="performance_history_machine"]').trigger('click');
  await flushPromises();
  expect(readHistory).toHaveBeenLastCalledWith('machine', 'day');
  expect(wrapper.get('[data-testid="performance_history_title"]').text()).toBe('Storico di NAS');
  expect(period.element.value).toBe('sixHours');
});

it('hides the collected data while the tracing is off and shows it once turned on', async () => {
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
  const state = wrapper.get('[data-testid="performance_state"]');
  expect(state.get('h2').text()).toBe('Tracciamento disattivato');
  expect(state.get('p').text()).toBe(
    'Riepiloghi, storico e avvisi sono disponibili con il tracciamento attivo. I dati già raccolti restano salvati.',
  );
  expect(wrapper.find('[data-testid="performance_history_title"]').exists()).toBe(false);
  expect(wrapper.text()).not.toContain('Nessun avviso registrato');

  await wrapper.get('[data-testid="performance_tracing"]').setValue(true);
  await flushPromises();
  expect(setTracing).toHaveBeenCalledWith(true);
  expect(wrapper.find('[data-testid="performance_state"]').exists()).toBe(false);
  expect(wrapper.get('[data-testid="performance_starting"]').text()).toBe(
    'Tracciamento attivo. I primi valori arrivano entro un minuto.',
  );
  expect(wrapper.text()).toContain('Nessun avviso registrato');
  expect(wrapper.text()).toContain('Nessuna operazione registrata');
});

it('says when the machine cannot trace and lets a failed reading be retried', async () => {
  vi.mocked(readPerformance)
    .mockResolvedValueOnce(overview({ available: false }))
    .mockRejectedValueOnce(new Error('Launcher unavailable'))
    .mockResolvedValue(overview());
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_state"]').text()).toContain(
    'Il tracciamento richiede un NAS installato.',
  );
  expect(wrapper.find('[data-testid="performance_summary"]').exists()).toBe(false);
  expect(wrapper.get('[data-testid="performance_tracing"]').attributes('disabled')).toBeDefined();
});

it('shows a refused reading with a retry', async () => {
  vi.mocked(readPerformance)
    .mockRejectedValueOnce(new Error('Launcher unavailable'))
    .mockResolvedValue(overview());
  const wrapper = await mounted();
  expect(wrapper.get('[data-testid="performance_error"]').text()).toContain(
    'Il launcher non risponde.',
  );
  expect(wrapper.find('[data-testid="performance_state"]').exists()).toBe(false);

  await wrapper.get('[data-testid="performance_error"] button').trigger('click');
  await flushPromises();
  expect(wrapper.find('[data-testid="performance_error"]').exists()).toBe(false);
});
