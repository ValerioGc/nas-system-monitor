import type { HistoryPoint, PerformanceOverview, PerformanceSettings, TracedUnit } from '@/types';

const MIB = 1024 * 1024;
const AT = Date.UTC(2026, 11, 23, 9, 0);

export function settings(): PerformanceSettings {
  return {
    notify: true,
    memory: true,
    cpu: true,
    requests: true,
    operations: true,
    thresholds: {
      slowRequestMs: 2000,
      slowShare: 5,
      requestMinutes: 5,
      growthHours: 6,
      growthPercent: 50,
      growthMb: 64,
      availablePercent: 10,
      availableMinutes: 5,
      swapPercent: 50,
      unitCpuPercent: 80,
      unitCpuMinutes: 10,
      machineCpuPercent: 90,
      machineCpuMinutes: 15,
      operationFactor: 3,
      stalledMinutes: 30,
    },
    excluded: [],
  };
}

export function unit(fields: Partial<TracedUnit> & Pick<TracedUnit, 'id' | 'kind'>): TracedUnit {
  return {
    name: null,
    memory: 100 * MIB,
    cpu: 250,
    capacity: null,
    peakDay: { value: 120 * MIB, at: AT },
    peakMonth: { value: 150 * MIB, at: AT },
    peakAll: { value: 200 * MIB, at: AT },
    startedAt: AT,
    restarts: 0,
    cpuTimeMs: 4000,
    responseMs: null,
    requests: null,
    seenAt: AT,
    ...fields,
  };
}

export function overview(fields: Partial<PerformanceOverview> = {}): PerformanceOverview {
  return {
    available: true,
    service: { enabled: true, running: true },
    watchdog: { enabled: false, applied: false },
    settings: settings(),
    defaults: settings(),
    units: [
      unit({ id: 'machine', kind: 'machine', memory: 3 * 1024 * MIB, capacity: 8 * 1024 * MIB }),
      unit({ id: 'swap', kind: 'swap', memory: 0, capacity: 2 * 1024 * MIB }),
      unit({ id: 'launcher', kind: 'launcher', memory: 40 * MIB, cpu: 50, responseMs: 12 }),
      unit({
        id: 'nas-file-manager',
        kind: 'app',
        name: 'File',
        memory: 300 * MIB,
        cpu: 900,
        restarts: 2,
        requests: { count: 40, slow: 2, failed: 0, averageMs: 1500, maxMs: 4000 },
      }),
      unit({ id: 'smbd', kind: 'service', memory: 20 * MIB, cpu: 0, peakDay: null }),
    ],
    operations: [
      {
        task: 'backup-1',
        source: 'nas-backup-manager',
        name: 'Copia notturna',
        startedAt: AT,
        durationMs: 125000,
        outcome: 'done',
        detail: '12 file',
        sourceName: 'Backup',
      },
      {
        task: 'backup-2',
        source: 'nas-backup-manager',
        name: 'Copia manuale',
        startedAt: AT,
        durationMs: 400,
        outcome: 'cancelled',
        detail: '',
      },
      {
        task: 'install-music',
        source: 'nas-app-manager',
        name: 'Musica',
        startedAt: AT + 60000,
        durationMs: 420000,
        outcome: 'failed',
        detail: 'Spazio esaurito',
        sourceName: 'Gestore applicazioni',
        notification: '31',
      },
    ],
    alerts: [
      {
        id: 7,
        at: AT,
        unit: 'nas-file-manager',
        kind: 'memoryGrowth',
        value: 300 * MIB,
        normal: 100 * MIB,
        notified: true,
        processes: [{ pid: 412, name: 'node', memory: 280 * MIB, cpuTimeMs: 61000 }],
      },
      {
        id: 8,
        at: AT,
        unit: 'machine',
        kind: 'machineCpu',
        value: 95,
        normal: 90,
        notified: false,
        processes: [],
      },
    ],
    ...fields,
  };
}

export function history(): HistoryPoint[] {
  return [
    { at: AT, memory: 100 * MIB, memoryMax: 110 * MIB, cpu: 100, cpuMax: 300 },
    { at: AT + 60000, memory: 120 * MIB, memoryMax: 130 * MIB, cpu: 200, cpuMax: 400 },
  ];
}
