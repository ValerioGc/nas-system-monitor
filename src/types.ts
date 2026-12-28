export type Section = 'monitor' | 'processes' | 'performance';

export type SensorGroup = 'cpu' | 'gpu' | 'ram' | 'disk' | 'board';

export type SensorMetric =
  'temperature' | 'usage' | 'power' | 'tdp' | 'frequency' | 'fan' | 'voltage' | 'memory' | 'load';

export interface Sensor {
  id: string;
  group: SensorGroup;
  device: string;
  label: string;
  metric: SensorMetric;
  value: number;
}

export type DiskReading =
  | { state: 'temperature'; celsius: number }
  | { state: 'standby' }
  | { state: 'missing' }
  | { state: 'failed'; cause: 'launcher' | 'disk' };

export type ProcessKind = 'user' | 'nas' | 'system';

export type ProcessState = 'running' | 'sleeping' | 'waiting' | 'stopped' | 'zombie' | 'idle';

export interface ProcessEntry {
  id: number;
  name: string;
  process: string;
  ram: number;
  cpu: number;
  gpu: number | null;
  state: ProcessState;
  kind: ProcessKind;
  started: number;
  unit: string | null;
  canTerminate: boolean;
  canRestart: boolean;
}

export type ProcessAction = 'terminate' | 'restart';

export type ProcessFilter = ProcessKind | 'all';

export type ProcessMemoryUnit = 'mb' | 'percent';

export interface SystemMetrics {
  cpu: number;
  cores: number;
  physicalCores?: number | null;
  temperature: number | null;
  ram: number;
  ramTotal: number;
  swap: number;
  swapTotal: number;
  load: number;
  uptime: number;
}

export interface Telemetry {
  metrics: SystemMetrics;
  processes: ProcessEntry[];
  sensors: Sensor[];
}

export interface Preferences {
  processMemoryUnit: ProcessMemoryUnit;
  widgetList: ProcessFilter;
  widgetHideQuiet: boolean;
  widgetSensors: string[];
  monitorCollapsed: boolean;
  refreshSeconds: number;
}

/** The kind of a unit the performance tracing reads, as the launcher names it. */
export type TracedKind =
  | 'machine'
  | 'swap'
  | 'launcher'
  | 'gateway'
  | 'engine'
  | 'trace'
  | 'app'
  | 'service'
  | 'system'
  | 'other';

export interface Peak {
  value: number;
  at: number;
}

export interface RequestSummary {
  count: number;
  slow: number;
  failed: number;
  averageMs: number;
  maxMs: number;
}

/** A unit of the NAS with its last minute. Memory in bytes, processor in hundredths of a percent. */
export interface TracedUnit {
  id: string;
  kind: TracedKind;
  name: string | null;
  memory: number;
  cpu: number;
  capacity: number | null;
  peakDay: Peak | null;
  peakMonth: Peak | null;
  peakAll: Peak;
  startedAt: number | null;
  restarts: number;
  cpuTimeMs: number;
  responseMs: number | null;
  requests: RequestSummary | null;
  seenAt: number;
}

export interface TracedOperation {
  task: string;
  source: string;
  name: string;
  startedAt: number;
  durationMs: number;
  outcome: string;
  detail?: string;
  sourceName?: string;
  /** The notification with the log of a failure. */
  notification?: string | null;
}

/** An alert or an operation as a row of its table. */
export interface TracedEvent {
  key: string;
  when: string;
  title: string;
  unit: string;
  detail: string;
  processes?: string[];
  notification?: string | null;
}

export type AlertKind =
  | 'requests'
  | 'memoryGrowth'
  | 'outOfMemory'
  | 'machineMemory'
  | 'swap'
  | 'cpu'
  | 'machineCpu'
  | 'operationSlow'
  | 'operationStalled'
  | 'unresponsive';

export interface AlertProcess {
  pid: number;
  name: string;
  memory: number;
  cpuTimeMs: number;
}

export interface PerformanceAlert {
  id: number;
  at: number;
  unit: string;
  kind: AlertKind;
  value: number;
  normal: number;
  notified: boolean;
  processes: AlertProcess[];
  unitName?: string;
  notification?: string | null;
}

export interface Thresholds {
  slowRequestMs: number;
  slowShare: number;
  requestMinutes: number;
  growthHours: number;
  growthPercent: number;
  growthMb: number;
  availablePercent: number;
  availableMinutes: number;
  swapPercent: number;
  unitCpuPercent: number;
  unitCpuMinutes: number;
  machineCpuPercent: number;
  machineCpuMinutes: number;
  operationFactor: number;
  stalledMinutes: number;
}

export type AlertGroup = 'memory' | 'cpu' | 'requests' | 'operations';

export interface PerformanceSettings extends Record<AlertGroup, boolean> {
  notify: boolean;
  thresholds: Thresholds;
  excluded: string[];
}

export interface PerformanceOverview {
  available: boolean;
  service: { enabled: boolean; running: boolean };
  watchdog: { enabled: boolean; applied: boolean };
  settings: PerformanceSettings;
  defaults: PerformanceSettings;
  units: TracedUnit[];
  operations: TracedOperation[];
  alerts: PerformanceAlert[];
}

/** The history the launcher keeps, by minute over a day or by hour over a month. */
export type HistorySource = 'day' | 'month';

/** The period shown on the charts, `boot` since the NAS was turned on. */
export type HistoryRange = 'hour' | 'sixHours' | 'twelveHours' | 'day' | 'boot';

/** One minute or one hour of a unit, the average and the highest reading. */
export interface HistoryPoint {
  at: number;
  memory: number;
  memoryMax: number;
  cpu: number;
  cpuMax: number;
}
