import { beforeEach, expect, it, vi } from 'vitest';
import { askNasShell } from '@/services/nasShell';
import {
  clearHistory,
  readHistory,
  readPerformance,
  savePerformanceSettings,
  setTracing,
  setWatchdog,
} from '@/services/performance';
import { settings } from '@/tests/fixtures/performance';

vi.mock('@/services/nasShell', () => ({ askNasShell: vi.fn() }));

beforeEach(() => vi.mocked(askNasShell).mockReset().mockResolvedValue(null));

it('asks the shell for the tracing, waiting longer for the switches', async () => {
  await readPerformance();
  await readHistory('nas-file-manager', 'month');
  await savePerformanceSettings(settings());
  await setTracing(true);
  await setWatchdog(false);
  await clearHistory();

  expect(vi.mocked(askNasShell).mock.calls).toEqual([
    ['performance'],
    ['performance-unit', { unit: 'nas-file-manager', range: 'month' }],
    ['performance-settings', settings()],
    ['performance-service', { enabled: true }, 40000],
    ['performance-watchdog', { enabled: false }, 40000],
    ['performance-clear'],
  ]);
});
