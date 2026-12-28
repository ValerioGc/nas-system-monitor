import { describe, expect, it } from 'vitest';
import { messages } from '@/i18n';
import { history, overview, unit } from '@/tests/fixtures/performance';
import {
  ALERT_GROUPS,
  chartLines,
  nearestSpot,
  formatAlertValue,
  formatCpu,
  formatDuration,
  formatMemory,
  machineUnits,
  nameOf,
  THRESHOLD_FIELDS,
  unitName,
} from '@/utils/performance';

const MIB = 1024 * 1024;
const kinds = messages.it.performance.kinds;

describe('the formats of the performance tracing', () => {
  it('writes sizes, processor shares and times in a readable unit', () => {
    expect(formatMemory(300 * MIB)).toBe('300 MB');
    expect(formatMemory(3 * 1024 * MIB)).toBe('3.0 GB');
    expect(formatCpu(250)).toBe('2.5%');
    expect(formatCpu(10000)).toBe('100%');
    expect(formatDuration(450)).toBe('450 ms');
    expect(formatDuration(12_400)).toBe('12 s');
    expect(formatDuration(125_000)).toBe('2 min');
    expect(formatDuration(7_500_000)).toBe('2 h 5 min');
  });

  it('writes the value of an alert in the unit of its kind', () => {
    expect(formatAlertValue('memoryGrowth', 300 * MIB)).toBe('300 MB');
    expect(formatAlertValue('outOfMemory', 2)).toBe('2');
    expect(formatAlertValue('operationSlow', 125_000)).toBe('2 min');
    expect(formatAlertValue('operationStalled', 1_800_000)).toBe('30 min');
    expect(formatAlertValue('unresponsive', 3)).toBe('3 min');
    expect(formatAlertValue('machineCpu', 95)).toBe('95%');
  });

  it('describes a bound for every threshold the launcher checks, in the four groups', () => {
    expect(new Set(THRESHOLD_FIELDS.map((field) => field.key))).toEqual(
      new Set(Object.keys(overview().settings.thresholds)),
    );
    expect(new Set(THRESHOLD_FIELDS.map((field) => field.group))).toEqual(new Set(ALERT_GROUPS));
    for (const field of THRESHOLD_FIELDS) {
      const value = overview().defaults.thresholds[field.key];
      expect(value).toBeGreaterThanOrEqual(field.min);
      expect(value).toBeLessThanOrEqual(field.max);
    }
  });
});

describe('the units of the tracing', () => {
  it('keeps the machine and the swap apart from the services', () => {
    const { machine, swap, others } = machineUnits(overview().units);
    expect(machine?.id).toBe('machine');
    expect(swap?.id).toBe('swap');
    expect(others.map((item) => item.id)).toEqual(['launcher', 'nas-file-manager', 'smbd']);
    expect(machineUnits([])).toEqual({ machine: null, swap: null, others: [] });
  });

  it('names a unit after its application, its identifier or its kind', () => {
    expect(unitName(unit({ id: 'nas-file-manager', kind: 'app', name: 'File' }), kinds)).toBe(
      'File',
    );
    expect(unitName(unit({ id: 'smbd', kind: 'service' }), kinds)).toBe('smbd');
    expect(unitName(unit({ id: 'nas-cipher', kind: 'engine' }), kinds)).toBe('Motore di cifratura');
    const units = overview().units;
    expect(nameOf('nas-file-manager', units, kinds)).toBe('File');
    expect(nameOf('swap', [], kinds)).toBe('Swap');
    expect(nameOf('nas-backup-manager', units, kinds)).toBe('nas-backup-manager');
  });
});

describe('the lines of a chart', () => {
  const scale = (metric: 'memory' | 'cpu', highest: number) => {
    const point = { ...history()[0], memoryMax: highest, cpuMax: highest };
    const format = metric === 'memory' ? formatMemory : formatCpu;
    return chartLines([point], metric, 600, 100).levels.map(({ value }) => format(value));
  };

  it('scales the average and the highest reading to the box', () => {
    const lines = chartLines(history(), 'cpu', 600, 100);
    expect(lines.peak).toBe(400);
    expect(lines.average).toBe('0,75 600,50');
    expect(lines.highest).toBe('0,25 600,0');
    expect(lines.levels.map(({ y }) => y)).toEqual([0, 25, 50, 75, 100]);
  });

  it('marks round levels that hold the highest reading', () => {
    expect(scale('cpu', 9900)).toEqual(['100%', '75%', '50%', '25%', '0%']);
    expect(scale('cpu', 4100)).toEqual(['60%', '40%', '20%', '0%']);
    expect(scale('cpu', 730)).toEqual(['8%', '6%', '4%', '2%', '0%']);
    expect(scale('memory', 300 * MIB)).toEqual(['384 MB', '256 MB', '128 MB', '0 MB']);
    expect(scale('memory', 1500 * MIB)).toEqual(['1.5 GB', '1.0 GB', '512 MB', '0 MB']);
    expect(scale('memory', 7000 * MIB)).toEqual(['8.0 GB', '6.0 GB', '4.0 GB', '2.0 GB', '0 MB']);
  });

  it('finds the point closest to a place in the box', () => {
    const { spots } = chartLines(history(), 'cpu', 600, 100);
    expect(spots[1]).toEqual({ x: 600, average: 50, highest: 0 });
    expect(nearestSpot(spots, -20)).toBe(0);
    expect(nearestSpot(spots, 290)).toBe(0);
    expect(nearestSpot(spots, 310)).toBe(1);
    expect(nearestSpot([], 10)).toBe(-1);
  });

  it('keeps the least top for a quiet unit and draws a single point at the end', () => {
    expect(scale('cpu', 3)).toEqual(['1%', '0.5%', '0%']);
    expect(scale('memory', MIB)).toEqual(['64 MB', '48 MB', '32 MB', '16 MB', '0 MB']);
    const lines = chartLines(history().slice(0, 1), 'cpu', 600, 100);
    expect(lines.average).toBe('600,66.7');
    expect(chartLines([], 'memory', 600, 100)).toMatchObject({ average: '', highest: '', peak: 0 });
  });
});
