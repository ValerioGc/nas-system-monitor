import { inject, onUnmounted, ref, watch, type InjectionKey } from 'vue';
import { useI18n } from '@/i18n';
import {
  clearHistory,
  readHistory,
  readPerformance,
  savePerformanceSettings,
  setTracing,
  setWatchdog,
} from '@/services/performance';
import type { HistoryPoint, HistoryRange, PerformanceOverview, PerformanceSettings } from '@/types';
import { failureMessage } from '@/utils/failureMessage';

/** The tracing writes one reading a minute, so reading more often shows nothing new. */
const REFRESH_MS = 60000;

export type PerformanceAction = 'tracing' | 'watchdog' | 'settings' | 'clear';

/**
 * The tracing of the launcher, read once a minute while `active` holds and the page is in sight.
 */
export function usePerformance(active: () => boolean = () => true) {
  const { t } = useI18n();
  const overview = ref<PerformanceOverview | null>(null);
  const error = ref('');
  const busy = ref<PerformanceAction | null>(null);
  const unit = ref('machine');
  const range = ref<HistoryRange>('day');
  const history = ref<HistoryPoint[]>([]);
  let timer: number | undefined;
  /** Only the latest reading of the history may fill the chart, an earlier one arrives too late. */
  let latest = 0;

  async function loadHistory() {
    const request = ++latest;
    try {
      const points = await readHistory(unit.value, range.value);
      if (request === latest) {
        history.value = points;
      }
    } catch (cause) {
      if (request === latest) {
        history.value = [];
        error.value = failureMessage(cause, t.value);
      }
    }
  }

  async function load() {
    try {
      overview.value = await readPerformance();
      error.value = '';
    } catch (cause) {
      error.value = failureMessage(cause, t.value);
      return;
    }
    await loadHistory();
  }

  async function run(action: PerformanceAction, work: () => Promise<void>) {
    if (busy.value) {
      return false;
    }
    busy.value = action;
    error.value = '';
    try {
      await work();
      return true;
    } catch (cause) {
      error.value = failureMessage(cause, t.value);
      return false;
    } finally {
      busy.value = null;
    }
  }

  const toggleTracing = (enabled: boolean) =>
    run('tracing', async () => {
      const service = await setTracing(enabled);
      if (overview.value) {
        overview.value.service = service;
      }
    });

  const toggleWatchdog = (enabled: boolean) =>
    run('watchdog', async () => {
      const watchdog = await setWatchdog(enabled);
      if (overview.value) {
        overview.value.watchdog = watchdog;
      }
    });

  const saveSettings = (settings: PerformanceSettings) =>
    run('settings', async () => {
      const saved = await savePerformanceSettings(settings);
      if (overview.value) {
        overview.value.settings = saved;
      }
    });

  const clear = () =>
    run('clear', async () => {
      await clearHistory();
      await load();
    });

  async function choose(next: string, nextRange: HistoryRange = range.value) {
    unit.value = next;
    range.value = nextRange;
    await loadHistory();
  }

  function refresh() {
    if (!document.hidden && active()) {
      void load();
    }
  }

  function stop() {
    window.clearInterval(timer);
    timer = undefined;
  }

  watch(
    active,
    (on) => {
      stop();
      if (on) {
        void load();
        timer = window.setInterval(refresh, REFRESH_MS);
      }
    },
    { immediate: true },
  );
  document.addEventListener('visibilitychange', refresh);
  onUnmounted(() => {
    stop();
    document.removeEventListener('visibilitychange', refresh);
  });

  return {
    overview,
    error,
    busy,
    unit,
    range,
    history,
    load,
    choose,
    toggleTracing,
    toggleWatchdog,
    saveSettings,
    clear,
  };
}

export type Performance = ReturnType<typeof usePerformance>;

export const PERFORMANCE: InjectionKey<Performance> = Symbol('performance');

/** The tracing the app shares between its page and its options, or one of its own without it. */
export function useSharedPerformance() {
  return inject(PERFORMANCE, () => usePerformance(), true);
}
