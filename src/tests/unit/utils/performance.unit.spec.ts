import { describe, expect, it } from 'vitest';
import { messages } from '@/i18n';
import { history, overview, unit } from '@/tests/fixtures/performance';
import {
  ALERT_GROUPS,
  chartLines,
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
  it('scales the average and the highest reading to the box', () => {
    const lines = chartLines(history(), 'cpu', 600, 100, 100);
    expect(lines.top).toBe(400);
    expect(lines.average).toBe('0,75 600,50');
    expect(lines.highest).toBe('0,25 600,0');
  });

  it('keeps the least top for a quiet unit and draws a single point at the end', () => {
    const lines = chartLines(history().slice(0, 1), 'memory', 600, 100, 1000 * MIB);
    expect(lines.top).toBe(1000 * MIB);
    expect(lines.average).toBe('600,90');
    expect(chartLines([], 'memory', 600, 100, 5)).toEqual({ average: '', highest: '', top: 5 });
  });
});
