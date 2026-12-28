import type { Translations } from '@/i18n';
import type {
  AlertGroup,
  AlertKind,
  HistoryPoint,
  HistoryRange,
  Thresholds,
  TracedUnit,
} from '@/types';

const MIB = 1024 * 1024;
const GIB = 1024 * MIB;

const HOUR_MS = 3600000;
export const DAY_MS = 24 * HOUR_MS;

const RANGE_MS: Record<Exclude<HistoryRange, 'boot'>, number> = {
  hour: HOUR_MS,
  sixHours: 6 * HOUR_MS,
  twelveHours: 12 * HOUR_MS,
  day: DAY_MS,
};

/** How long a period lasts, a day while the uptime of the NAS is unknown. */
export function rangeLength(range: HistoryRange, uptimeSeconds: number | null) {
  return range === 'boot' ? (uptimeSeconds ?? 0) * 1000 || DAY_MS : RANGE_MS[range];
}

export function formatMemory(bytes: number) {
  return bytes >= GIB ? `${(bytes / GIB).toFixed(1)} GB` : `${Math.round(bytes / MIB)} MB`;
}

export function formatCpu(hundredths: number) {
  return `${Math.round(hundredths / 10) / 10}%`;
}

export function formatDuration(ms: number) {
  if (ms < 1000) {
    return `${ms} ms`;
  }
  const seconds = Math.round(ms / 1000);
  if (seconds < 60) {
    return `${seconds} s`;
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) {
    return `${minutes} min`;
  }
  return `${Math.floor(minutes / 60)} h ${minutes % 60} min`;
}

/** The value of an alert in the unit its kind is measured in. */
export function formatAlertValue(kind: AlertKind, value: number) {
  switch (kind) {
    case 'memoryGrowth':
      return formatMemory(value);
    case 'outOfMemory':
      return String(value);
    case 'operationSlow':
    case 'operationStalled':
      return formatDuration(value);
    case 'unresponsive':
      return `${value} min`;
    default:
      return `${value}%`;
  }
}

export type ThresholdUnit = 'ms' | 'percent' | 'minutes' | 'hours' | 'mb' | 'times';

export interface ThresholdField {
  key: keyof Thresholds;
  group: AlertGroup;
  unit: ThresholdUnit;
  min: number;
  max: number;
}

/** The thresholds the launcher accepts, by group, with the bounds it checks again. */
export const THRESHOLD_FIELDS: readonly ThresholdField[] = [
  { key: 'growthHours', group: 'memory', unit: 'hours', min: 1, max: 24 },
  { key: 'growthPercent', group: 'memory', unit: 'percent', min: 5, max: 1000 },
  { key: 'growthMb', group: 'memory', unit: 'mb', min: 1, max: 65536 },
  { key: 'availablePercent', group: 'memory', unit: 'percent', min: 1, max: 50 },
  { key: 'availableMinutes', group: 'memory', unit: 'minutes', min: 1, max: 60 },
  { key: 'swapPercent', group: 'memory', unit: 'percent', min: 1, max: 100 },
  { key: 'unitCpuPercent', group: 'cpu', unit: 'percent', min: 5, max: 100 },
  { key: 'unitCpuMinutes', group: 'cpu', unit: 'minutes', min: 1, max: 120 },
  { key: 'machineCpuPercent', group: 'cpu', unit: 'percent', min: 5, max: 100 },
  { key: 'machineCpuMinutes', group: 'cpu', unit: 'minutes', min: 1, max: 120 },
  { key: 'slowRequestMs', group: 'requests', unit: 'ms', min: 100, max: 60000 },
  { key: 'slowShare', group: 'requests', unit: 'percent', min: 1, max: 100 },
  { key: 'requestMinutes', group: 'requests', unit: 'minutes', min: 1, max: 60 },
  { key: 'operationFactor', group: 'operations', unit: 'times', min: 2, max: 20 },
  { key: 'stalledMinutes', group: 'operations', unit: 'minutes', min: 5, max: 1440 },
];

export const ALERT_GROUPS: readonly AlertGroup[] = ['memory', 'cpu', 'requests', 'operations'];

/** The units that stand for the whole machine, shown in the summary and not in the table. */
const MACHINE_KINDS = new Set<TracedUnit['kind']>(['machine', 'swap']);

export function machineUnits(units: TracedUnit[]) {
  return {
    machine: units.find((unit) => unit.kind === 'machine') ?? null,
    swap: units.find((unit) => unit.kind === 'swap') ?? null,
    others: units.filter((unit) => !MACHINE_KINDS.has(unit.kind)),
  };
}

export type ChartMetric = 'memory' | 'cpu';

/** A value marked across a chart, and its height in the box of the lines. */
export interface ChartLevel {
  value: number;
  y: number;
}

/** Where a point falls in the box of the lines. */
export interface ChartSpot {
  x: number;
  average: number;
  highest: number;
}

export interface ChartLines {
  /** The place of each point, in the order of the points. */
  spots: ChartSpot[];
  average: string;
  highest: string;
  /** The highest reading of the period. */
  peak: number;
  /** The levels of the scale from the top down to zero, evenly spaced. */
  levels: ChartLevel[];
}

/** The least top of the scale, so that a quiet unit does not look busy. */
const LEAST: Record<ChartMetric, number> = { memory: 64 * MIB, cpu: 100 };

/** The widest scale is divided in this many parts, the others in fewer. */
const DIVISIONS = 4;

/** The distance between two levels, a round value such as 25% or 512 MB. */
function levelStep(metric: ChartMetric, highest: number): number {
  const least = Math.max(LEAST[metric], highest) / DIVISIONS;
  if (metric === 'memory') {
    return 2 ** Math.ceil(Math.log2(least));
  }
  const magnitude = 10 ** Math.floor(Math.log10(least));
  // A step under a tenth of a percent would show the same value twice.
  const steps = [1, 2, 2.5, 5, 10].map((part) => part * magnitude);
  return steps.find((step) => step >= least && step % 10 === 0) ?? least;
}

/**
 * The average and the highest reading of each point in a box of `width` by `height`, with the
 * levels of the scale that holds them.
 */
export function chartLines(
  points: HistoryPoint[],
  metric: ChartMetric,
  width: number,
  height: number,
): ChartLines {
  const highestOf = (point: HistoryPoint) => (metric === 'memory' ? point.memoryMax : point.cpuMax);
  const averageOf = (point: HistoryPoint) => (metric === 'memory' ? point.memory : point.cpu);
  const peak = Math.max(0, ...points.map(highestOf));
  const step = levelStep(metric, peak);
  const divisions = Math.ceil(Math.max(LEAST[metric], peak) / step);
  const top = divisions * step;
  const levels = Array.from({ length: divisions + 1 }, (_, index) => ({
    value: top - index * step,
    y: (index / divisions) * height,
  }));
  const first = points[0]?.at ?? 0;
  const span = Math.max(1, (points.at(-1)?.at ?? 0) - first);
  const rounded = (value: number) => Math.round(value * 10) / 10;
  const heightOf = (value: number) => rounded(height - (value / top) * height);
  const spots = points.map((point) => ({
    x: rounded(points.length === 1 ? width : ((point.at - first) / span) * width),
    average: heightOf(averageOf(point)),
    highest: heightOf(highestOf(point)),
  }));
  return {
    spots,
    average: spots.map((spot) => `${spot.x},${spot.average}`).join(' '),
    highest: spots.map((spot) => `${spot.x},${spot.highest}`).join(' '),
    peak,
    levels,
  };
}

/** The index of the point closest to `x`, -1 without points. */
export function nearestSpot(spots: ChartSpot[], x: number) {
  return spots.reduce(
    (best, spot, index) =>
      best < 0 || Math.abs(spot.x - x) < Math.abs((spots[best]?.x ?? 0) - x) ? index : best,
    -1,
  );
}

/** Units known by their identifier, such as a Samba or Syncthing service. */
const NAMED_BY_ID = new Set<TracedUnit['kind']>(['app', 'service', 'system']);

/** The name a unit is shown with, the application name when the launcher knows it. */
export function unitName(
  unit: Pick<TracedUnit, 'id' | 'kind' | 'name'>,
  kinds: Translations['performance']['kinds'],
) {
  if (unit.name) {
    return unit.name;
  }
  return NAMED_BY_ID.has(unit.kind) ? unit.id : kinds[unit.kind];
}

/** The name of the unit an alert or an operation names, out of the units that were traced. */
export function nameOf(
  id: string,
  units: TracedUnit[],
  kinds: Translations['performance']['kinds'],
  label: string = id,
) {
  const found = units.find((unit) => unit.id === id);
  if (found) {
    return unitName(found, kinds);
  }
  return id === 'machine' || id === 'swap' ? kinds[id] : label;
}
