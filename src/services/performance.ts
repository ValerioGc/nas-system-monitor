import { askNasShell } from '@/services/nasShell';
import type {
  HistoryPoint,
  HistorySource,
  PerformanceOverview,
  PerformanceSettings,
} from '@/types';

/** Turning the tracing or the watchdog on goes through a root unit, and takes a few seconds. */
const SWITCH_WAIT_MS = 40000;

export const readPerformance = () => askNasShell<PerformanceOverview>('performance');

export const readHistory = (unit: string, range: HistorySource) =>
  askNasShell<HistoryPoint[]>('performance-unit', { unit, range });

export const savePerformanceSettings = (settings: PerformanceSettings) =>
  askNasShell<PerformanceSettings>('performance-settings', settings);

export const setTracing = (enabled: boolean) =>
  askNasShell<PerformanceOverview['service']>('performance-service', { enabled }, SWITCH_WAIT_MS);

export const setWatchdog = (enabled: boolean) =>
  askNasShell<PerformanceOverview['watchdog']>('performance-watchdog', { enabled }, SWITCH_WAIT_MS);

export const clearHistory = () => askNasShell<null>('performance-clear');
