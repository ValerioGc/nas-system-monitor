import { flushPromises, mount } from '@vue/test-utils';
import { beforeEach, expect, it, vi } from 'vitest';
import MonitorPage from '@/components/sections/MonitorPage.vue';
import { notifyNasShell, readSmart } from '@/services/nasShell';
import { setLocale } from '@/i18n';
import { SENSORS, sensor, telemetry } from '@/tests/fixtures/telemetry';

vi.mock('@/services/nasShell', () => ({ notifyNasShell: vi.fn(() => true), readSmart: vi.fn() }));

beforeEach(() => {
  localStorage.clear();
  setLocale('it');
  vi.mocked(notifyNasShell).mockClear();
  vi.mocked(readSmart).mockReset();
});

it('shows the sensors part by part, the summary, and puts a sensor in the widget', async () => {
  const wrapper = mount(MonitorPage, {
    props: { sensors: SENSORS, metrics: telemetry().metrics },
  });

  expect(wrapper.get('[data-testid="group_cpu"]').findAll('.sensor_card')).toHaveLength(3);
  expect(wrapper.get('[data-testid="group_gpu"]').text()).toContain('Nessun sensore disponibile');
  expect(wrapper.get('[data-testid="summary_uptime"]').text()).toBe('1 g 1 h');
  expect(wrapper.get('[data-testid="summary_cores"]').text()).toBe('4');
  expect(wrapper.get('[data-testid="summary_threads"]').text()).toBe('8');
  expect(wrapper.get('[data-testid="summary_ram"]').text()).toBe('6 / 8 GB');
  expect(
    wrapper
      .get('[data-testid="summary"]')
      .findAll('dt')
      .map((item) => item.text()),
  ).toEqual(['Core', 'Thread', 'RAM utilizzata / totale', 'Acceso da']);
  expect(wrapper.get('[data-testid="widget_count"]').text()).toBe('2 di 6 nel widget');

  await wrapper.get('[data-testid="sensor_pin_disk-sda-usage"]').trigger('click');
  expect(wrapper.get('[data-testid="widget_count"]').text()).toBe('3 di 6 nel widget');
});

it('shows the fans and voltages of the mainboard in their own part, with their units', () => {
  const wrapper = mount(MonitorPage, {
    props: {
      sensors: [
        ...SENSORS,
        sensor({
          id: 'board-nct6798-hwmon2-fan-1',
          group: 'board',
          device: 'nct6798',
          label: 'CPU Fan',
          metric: 'fan',
          value: 1180,
        }),
        sensor({
          id: 'cpu-load-1',
          group: 'cpu',
          device: 'CPU',
          label: '1 min',
          metric: 'load',
          value: 0.52,
        }),
      ],
      metrics: null,
    },
  });

  const board = wrapper.get('[data-testid="group_board"]');
  expect(board.get('h2').text()).toBe('Scheda madre');
  expect(board.get('[data-testid="sensor_board-nct6798-hwmon2-fan-1"]').text()).toContain(
    '1180 RPM',
  );
  const load = wrapper.get('[data-testid="sensor_cpu-load-1"]');
  expect(load.text()).toContain('Carico medio');
  expect(load.text()).toContain('CPU · ultimo minuto');
  expect(load.find('.sensor_bar').exists()).toBe(false);
});

it('leaves the summary out until the machine is read, and counts hours alone', async () => {
  const wrapper = mount(MonitorPage, { props: { sensors: [], metrics: null } });
  expect(wrapper.find('[data-testid="summary"]').exists()).toBe(false);

  await wrapper.setProps({ metrics: { ...telemetry().metrics, uptime: 7200 } });
  expect(wrapper.get('[data-testid="summary_uptime"]').text()).toBe('2 h');
});

it('keeps logical threads separate when physical topology is unavailable or the launcher is older', async () => {
  const metrics = { ...telemetry().metrics };
  delete metrics.physicalCores;
  const wrapper = mount(MonitorPage, { props: { sensors: [], metrics } });
  expect(wrapper.get('[data-testid="summary_cores"]').text()).toBe('-');
  expect(wrapper.get('[data-testid="summary_threads"]').text()).toBe('8');

  await wrapper.setProps({ metrics: { ...metrics, physicalCores: null } });
  expect(wrapper.get('[data-testid="summary_cores"]').text()).toBe('-');
});

const disk = (name: string) =>
  sensor({ id: `disk-${name}-usage`, group: 'disk', device: `${name} (HDD)`, label: 'activity' });

it('reads on opening the disks that no sensor warms, one at a time, and reports only failures', async () => {
  const started: string[] = [];
  let release = () => {};
  const held = new Promise<unknown>((resolve) => {
    release = () => resolve({ temperature: { current: 38 } });
  });
  const answers: Record<string, () => Promise<unknown>> = {
    sda: () => held,
    sdb: () => Promise.resolve({ standby: true }),
    sdc: () => Promise.reject(new Error('Launcher unavailable')),
  };
  vi.mocked(readSmart).mockImplementation((device) => {
    started.push(device);
    return answers[device]?.() ?? Promise.resolve(null);
  });
  const wrapper = mount(MonitorPage, {
    props: { sensors: [...SENSORS, disk('sdb'), disk('sdc')], metrics: telemetry().metrics },
  });
  const button = wrapper.get('[data-testid="disk_read_temperatures"]');
  await flushPromises();

  expect(started).toEqual(['sda']);
  expect(button.text()).toBe('Lettura in corso');
  expect(button.attributes('disabled')).toBeDefined();
  release();
  await flushPromises();

  expect(started).toEqual(['sda', 'sdb', 'sdc']);
  expect(button.text()).toBe('Leggi temperature');
  expect(wrapper.get('[data-testid="sensor_disk-sda-smart"]').text()).toContain('38 °C');
  expect(notifyNasShell).toHaveBeenCalledExactlyOnceWith(
    'Temperatura dei dischi non letta',
    'sdc (HDD). Il launcher non ha risposto. La lettura può essere ripetuta tra qualche istante.',
    'error',
  );

  await wrapper.setProps({ sensors: [...SENSORS, disk('sdb')] });
  await flushPromises();
  expect(started).toHaveLength(3);
});

it('reads again on request, and notifies why a disk gave no degrees', async () => {
  const answers: Record<string, () => Promise<unknown>> = {
    sda: () => Promise.resolve({ temperature: { current: 38 } }),
    sdb: () => Promise.resolve({ standby: true }),
    sdc: () => Promise.resolve({ smart_status: { passed: true } }),
    sdd: () => Promise.reject(new Error('smartctl: open device failed')),
    sde: () => Promise.reject(new Error()),
    sdf: () => Promise.reject(new Error('Launcher unavailable')),
  };
  vi.mocked(readSmart).mockImplementation((device) => answers[device]?.() ?? Promise.resolve(null));
  const wrapper = mount(MonitorPage, {
    props: {
      sensors: [...SENSORS, ...['sdb', 'sdc', 'sdd', 'sde', 'sdf'].map(disk)],
      metrics: telemetry().metrics,
    },
  });
  await flushPromises();
  vi.mocked(notifyNasShell).mockClear();
  vi.mocked(readSmart).mockClear();

  await wrapper.get('[data-testid="disk_read_temperatures"]').trigger('click');
  await flushPromises();

  expect(readSmart).toHaveBeenCalledTimes(6);
  expect(wrapper.find('[data-testid="sensor_pin_disk-sda-smart"]').exists()).toBe(false);
  expect(notifyNasShell).toHaveBeenCalledTimes(4);
  expect(notifyNasShell).toHaveBeenCalledWith(
    'Dischi in standby',
    'sdb (HDD). I dischi in standby non vengono svegliati per la lettura.',
    'info',
  );
  expect(notifyNasShell).toHaveBeenCalledWith(
    'Temperatura dei dischi non disponibile',
    'sdc (HDD). Il disco non comunica la temperatura tramite S.M.A.R.T.',
    'warning',
  );
  expect(notifyNasShell).toHaveBeenCalledWith(
    'Temperatura dei dischi non letta',
    'sdd (HDD), sde (HDD). Nessuna risposta alla richiesta S.M.A.R.T. La lettura può essere ripetuta più tardi.',
    'error',
  );
  expect(notifyNasShell).toHaveBeenCalledWith(
    'Temperatura dei dischi non letta',
    'sdf (HDD). Il launcher non ha risposto. La lettura può essere ripetuta tra qualche istante.',
    'error',
  );
});

it('offers no reading when every disk already has a temperature from its sensors', () => {
  const wrapper = mount(MonitorPage, {
    props: {
      sensors: [
        sensor({
          id: 'disk-nvme0n1-temp-0',
          group: 'disk',
          device: 'nvme0n1',
          metric: 'temperature',
        }),
      ],
      metrics: null,
    },
  });
  expect(wrapper.find('[data-testid="disk_read_temperatures"]').exists()).toBe(false);
});
