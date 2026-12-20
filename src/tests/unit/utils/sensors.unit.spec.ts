import { expect, it } from 'vitest';
import {
  chosen,
  fill,
  filterProcesses,
  formatValue,
  inGroup,
  disksWithoutTemperature,
  failedReading,
  isQuiet,
  readingOf,
  tone,
} from '@/utils/sensors';
import { PROCESSES, SENSORS, process, sensor } from '@/tests/fixtures/telemetry';

it('writes each reading with its unit', () => {
  expect(formatValue(sensor({ value: 42.4 }))).toBe('42%');
  expect(formatValue(sensor({ metric: 'temperature', value: 51.6 }))).toBe('52 °C');
  expect(formatValue(sensor({ metric: 'power', value: 12.34 }))).toBe('12.3 W');
  expect(formatValue(sensor({ metric: 'tdp', value: 65 }))).toBe('65.0 W');
  expect(formatValue(sensor({ metric: 'frequency', value: 3412 }))).toBe('3.41 GHz');
  expect(formatValue(sensor({ metric: 'frequency', value: 800 }))).toBe('800 MHz');
  expect(formatValue(sensor({ metric: 'fan', value: 1180 }))).toBe('1180 RPM');
  expect(formatValue(sensor({ metric: 'voltage', value: 1.032 }))).toBe('1.03 V');
  expect(formatValue(sensor({ metric: 'memory', value: 2.04 }))).toBe('2.0 GB');
  expect(formatValue(sensor({ metric: 'load', value: 0.5 }))).toBe('0.50');
});

it('fills a bar for shares and degrees only, and says how hot or busy a reading is', () => {
  expect(fill(sensor({ value: 150 }))).toBe(1);
  expect(fill(sensor({ value: -5 }))).toBe(0);
  expect(fill(sensor({ metric: 'power' }))).toBeNull();
  for (const metric of ['frequency', 'fan', 'voltage', 'memory', 'load'] as const) {
    expect(fill(sensor({ metric, value: 50 }))).toBeNull();
    expect(tone(sensor({ metric, value: 5000 }))).toBe('normal');
  }
  expect(tone(sensor({ value: 10 }))).toBe('normal');
  expect(tone(sensor({ value: 75 }))).toBe('warning');
  expect(tone(sensor({ value: 95 }))).toBe('danger');
  expect(tone(sensor({ metric: 'temperature', value: 86 }))).toBe('danger');
  expect(tone(sensor({ metric: 'tdp', value: 300 }))).toBe('normal');
});

it('groups the sensors, keeps the order of the chosen ones and filters the processes', () => {
  expect(inGroup(SENSORS, 'cpu')).toHaveLength(3);
  expect(chosen(SENSORS, ['ram-usage', 'gone', 'cpu-usage']).map((item) => item.id)).toEqual([
    'ram-usage',
    'cpu-usage',
  ]);
  expect(filterProcesses(PROCESSES, 'all')).toHaveLength(3);
  expect(filterProcesses(PROCESSES, 'nas').map((item) => item.name)).toEqual(['nas-os']);
});

it('calls quiet a process that waits and uses nothing at all', () => {
  const kworker = process({ state: 'idle', cpu: 0, gpu: null, ram: 0 });
  expect(isQuiet(kworker)).toBe(true);
  expect(isQuiet({ ...kworker, state: 'sleeping', gpu: 0 })).toBe(true);
  expect(isQuiet({ ...kworker, state: 'running' })).toBe(false);
  expect(isQuiet({ ...kworker, cpu: 0.1 })).toBe(false);
  expect(isQuiet({ ...kworker, gpu: 2 })).toBe(false);
  expect(isQuiet({ ...kworker, ram: 4 })).toBe(false);
});

it('judges a disk temperature by the limits of disks, lower than those of a processor', () => {
  const disk = (device: string, value: number) =>
    sensor({ group: 'disk', device, metric: 'temperature', value });
  expect(tone(sensor({ metric: 'temperature', value: 50 }))).toBe('normal');
  expect(tone(disk('sda (WDC)', 50))).toBe('warning');
  expect(tone(disk('sda (WDC)', 56))).toBe('danger');
  expect(tone(disk('nvme0n1 (Samsung)', 50))).toBe('normal');
});

it('asks S.M.A.R.T. only for the disks whose sensors give no temperature', () => {
  expect(
    disksWithoutTemperature([
      ...SENSORS,
      sensor({ id: 'disk-sdb-usage', group: 'disk', device: 'sdb (ST4000)', label: 'activity' }),
      sensor({
        id: 'disk-sdb-temp-0',
        group: 'disk',
        device: 'sdb (ST4000)',
        metric: 'temperature',
      }),
    ]),
  ).toEqual([{ name: 'sda', device: 'sda (WDC)' }]);
});

it('reads the temperature, the standby or the absence of both from a S.M.A.R.T. answer', () => {
  expect(readingOf({ temperature: { current: 41 } })).toEqual({
    state: 'temperature',
    celsius: 41,
  });
  expect(readingOf({ standby: true, temperature: { current: 41 } })).toEqual({ state: 'standby' });
  expect(readingOf({ smart_status: { passed: true } })).toEqual({ state: 'missing' });
  expect(readingOf(null)).toEqual({ state: 'missing' });
});

it('tells a launcher that does not answer apart from a disk that does not', () => {
  expect(failedReading(new Error('Launcher unavailable'))).toEqual({
    state: 'failed',
    cause: 'launcher',
  });
  expect(failedReading(new Error('smartctl: open device failed'))).toEqual({
    state: 'failed',
    cause: 'disk',
  });
  expect(failedReading('Launcher unavailable')).toEqual({ state: 'failed', cause: 'disk' });
});
