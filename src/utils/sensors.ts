import { temperatureTone, type TemperatureSource } from '@valeriogc/nas-base-app';
import type {
  DiskReading,
  ProcessEntry,
  ProcessFilter,
  Sensor,
  SensorGroup,
  SensorMetric,
} from '@/types';

export const GROUPS: SensorGroup[] = ['cpu', 'gpu', 'ram', 'disk', 'board'];

/** A clock from a thousand megahertz up reads in gigahertz. */
function frequency(megahertz: number) {
  return megahertz >= 1000 ? `${(megahertz / 1000).toFixed(2)} GHz` : `${megahertz.toFixed(0)} MHz`;
}

const FORMATS: Record<SensorMetric, (value: number) => string> = {
  temperature: (value) => `${value.toFixed(0)} °C`,
  usage: (value) => `${value.toFixed(0)}%`,
  power: (value) => `${value.toFixed(1)} W`,
  tdp: (value) => `${value.toFixed(1)} W`,
  frequency,
  fan: (value) => `${value.toFixed(0)} RPM`,
  voltage: (value) => `${value.toFixed(2)} V`,
  memory: (value) => `${value.toFixed(1)} GB`,
  load: (value) => value.toFixed(2),
};

export function formatValue(sensor: Pick<Sensor, 'metric' | 'value'>) {
  return FORMATS[sensor.metric](sensor.value);
}

/** Only shares and degrees fill a bar, the other readings have no ceiling to measure against. */
export function fill(sensor: Pick<Sensor, 'metric' | 'value'>) {
  if (sensor.metric !== 'usage' && sensor.metric !== 'temperature') {
    return null;
  }

  return Math.min(Math.max(sensor.value / 100, 0), 1);
}

type Judged = Pick<Sensor, 'metric' | 'value' | 'group' | 'device'>;

function temperatureSource(sensor: Judged): TemperatureSource {
  if (sensor.group !== 'disk') {
    return 'chip';
  }
  return sensor.device.startsWith('nvme') ? 'nvme' : 'disk';
}

export function tone(sensor: Judged) {
  if (sensor.metric === 'temperature') {
    return temperatureTone(sensor.value, temperatureSource(sensor));
  }
  if (sensor.metric !== 'usage') {
    return 'normal';
  }

  if (sensor.value >= 90) {
    return 'danger';
  }

  return sensor.value >= 70 ? 'warning' : 'normal';
}

/**
 * The disks whose sensors give no temperature, which only S.M.A.R.T. can tell. Their sensors are
 * named `disk-<kernel name>-<reading>`.
 */
export function disksWithoutTemperature(sensors: Sensor[]) {
  const disks = new Map<string, { name: string; device: string; warm: boolean }>();
  for (const sensor of inGroup(sensors, 'disk')) {
    const name = sensor.id.split('-')[1];
    if (!name) {
      continue;
    }
    const disk = disks.get(name) ?? { name, device: sensor.device, warm: false };
    disk.warm ||= sensor.metric === 'temperature';
    disks.set(name, disk);
  }
  return [...disks.values()]
    .filter((disk) => !disk.warm)
    .map(({ name, device }) => ({ name, device }));
}

/** What the S.M.A.R.T. answer of the launcher says about the temperature of a disk. */
export function readingOf(data: unknown): DiskReading {
  const answer = data && typeof data === 'object' ? (data as Record<string, unknown>) : {};
  if (answer.standby === true) {
    return { state: 'standby' };
  }
  const temperature = answer.temperature;
  const current =
    temperature && typeof temperature === 'object'
      ? (temperature as Record<string, unknown>).current
      : undefined;
  return typeof current === 'number' && Number.isFinite(current)
    ? { state: 'temperature', celsius: current }
    : { state: 'missing' };
}

/** Why a S.M.A.R.T. reading failed, told apart only as far as the next step differs. */
export function failedReading(cause: unknown): DiskReading {
  const launcher = cause instanceof Error && cause.message === 'Launcher unavailable';
  return { state: 'failed', cause: launcher ? 'launcher' : 'disk' };
}

export function inGroup(sensors: Sensor[], group: SensorGroup) {
  return sensors.filter((sensor) => sensor.group === group);
}

export function chosen(sensors: Sensor[], ids: readonly string[]) {
  return ids.flatMap((id) => sensors.find((sensor) => sensor.id === id) ?? []);
}

export function filterProcesses(processes: ProcessEntry[], filter: ProcessFilter) {
  return filter === 'all' ? processes : processes.filter((process) => process.kind === filter);
}

export function isQuiet(process: ProcessEntry) {
  return (
    process.state !== 'running' && process.cpu <= 0 && (process.gpu ?? 0) <= 0 && process.ram <= 0
  );
}
