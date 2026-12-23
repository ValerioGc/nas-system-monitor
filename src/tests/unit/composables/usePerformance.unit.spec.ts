import { defineComponent, ref } from 'vue';
import { flushPromises, mount } from '@vue/test-utils';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import {
  PERFORMANCE,
  usePerformance,
  useSharedPerformance,
  type Performance,
} from '@/composables/usePerformance';
import { messages, setLocale } from '@/i18n';
import {
  clearHistory,
  readHistory,
  readPerformance,
  savePerformanceSettings,
  setTracing,
  setWatchdog,
} from '@/services/performance';
import { history, overview, settings } from '@/tests/fixtures/performance';

vi.mock('@/services/performance', () => ({
  clearHistory: vi.fn(),
  readHistory: vi.fn(),
  readPerformance: vi.fn(),
  savePerformanceSettings: vi.fn(),
  setTracing: vi.fn(),
  setWatchdog: vi.fn(),
}));

function mounted(use: () => Performance = () => usePerformance(), provided?: Performance) {
  let api!: Performance;
  const wrapper = mount(
    defineComponent({
      setup() {
        api = use();
        return () => null;
      },
    }),
    provided ? { global: { provide: { [PERFORMANCE]: provided } } } : {},
  );
  return { api, wrapper };
}

beforeEach(() => {
  setLocale('it');
  vi.useFakeTimers();
  vi.mocked(readPerformance).mockReset().mockResolvedValue(overview());
  vi.mocked(readHistory).mockReset().mockResolvedValue(history());
  vi.mocked(clearHistory).mockReset().mockResolvedValue(null);
});
afterEach(() => vi.useRealTimers());

it('reads the overview and the history of the machine, then again every minute in sight', async () => {
  const { api, wrapper } = mounted();
  await flushPromises();
  expect(api.overview.value?.units).toHaveLength(5);
  expect(api.history.value).toEqual(history());
  expect(readHistory).toHaveBeenCalledWith('machine', 'day');

  await vi.advanceTimersByTimeAsync(60000);
  expect(readPerformance).toHaveBeenCalledTimes(2);
  const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true);
  await vi.advanceTimersByTimeAsync(60000);
  expect(readPerformance).toHaveBeenCalledTimes(2);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(readPerformance).toHaveBeenCalledTimes(2);
  hidden.mockRestore();
  document.dispatchEvent(new Event('visibilitychange'));
  await flushPromises();
  expect(readPerformance).toHaveBeenCalledTimes(3);
  wrapper.unmount();
  document.dispatchEvent(new Event('visibilitychange'));
  expect(readPerformance).toHaveBeenCalledTimes(3);
});

it('reads only while it is active, and at once when it becomes active', async () => {
  const active = ref(false);
  const { wrapper } = mounted(() => usePerformance(() => active.value));
  await vi.advanceTimersByTimeAsync(60000);
  document.dispatchEvent(new Event('visibilitychange'));
  expect(readPerformance).not.toHaveBeenCalled();

  active.value = true;
  await flushPromises();
  expect(readPerformance).toHaveBeenCalledOnce();
  await vi.advanceTimersByTimeAsync(60000);
  expect(readPerformance).toHaveBeenCalledTimes(2);

  active.value = false;
  await flushPromises();
  await vi.advanceTimersByTimeAsync(120000);
  expect(readPerformance).toHaveBeenCalledTimes(2);
  wrapper.unmount();
});

it('takes the tracing the app provides, or reads one of its own without it', async () => {
  const provided = { overview: ref(null) } as unknown as Performance;
  const shared = mounted(useSharedPerformance, provided);
  await flushPromises();
  expect(shared.api).toBe(provided);
  expect(readPerformance).not.toHaveBeenCalled();
  shared.wrapper.unmount();

  const own = mounted(useSharedPerformance);
  await flushPromises();
  expect(own.api).not.toBe(provided);
  expect(readPerformance).toHaveBeenCalledOnce();
  own.wrapper.unmount();
});

it('keeps the history of the unit chosen last when an earlier reading arrives after it', async () => {
  const { api } = mounted();
  await flushPromises();
  let late: (points: ReturnType<typeof history>) => void = () => undefined;
  let refused: (cause: Error) => void = () => undefined;
  vi.mocked(readHistory)
    .mockReturnValueOnce(
      new Promise((resolve) => {
        late = resolve;
      }),
    )
    .mockReturnValueOnce(
      new Promise((_, reject) => {
        refused = reject;
      }),
    )
    .mockResolvedValueOnce([]);
  const first = api.choose('smbd');
  const second = api.choose('nas-file-manager');
  const third = api.choose('launcher');
  await third;
  late(history());
  refused(new Error('not a traced unit'));
  await Promise.all([first, second]);
  expect(api.history.value).toEqual([]);
  expect(api.error.value).toBe('');
});

it('shows the history of another unit and period, and empties it when it is refused', async () => {
  const { api } = mounted();
  await flushPromises();
  await api.choose('nas-file-manager', 'month');
  expect(readHistory).toHaveBeenLastCalledWith('nas-file-manager', 'month');
  expect([api.unit.value, api.range.value]).toEqual(['nas-file-manager', 'month']);

  vi.mocked(readHistory).mockRejectedValueOnce(new Error('not a traced unit'));
  await api.choose('smbd');
  expect(api.history.value).toEqual([]);
  expect(api.error.value).toBe('not a traced unit');
});

it('keeps the reason of a refused overview, translated when it is known', async () => {
  vi.mocked(readPerformance).mockRejectedValueOnce(new Error('Performance tracing unavailable'));
  vi.mocked(setTracing).mockResolvedValueOnce({ enabled: true, running: true });
  vi.mocked(setWatchdog).mockResolvedValueOnce({ enabled: true, applied: false });
  vi.mocked(savePerformanceSettings).mockResolvedValueOnce(settings());
  const { api } = mounted();
  await flushPromises();
  expect(api.error.value).toBe(messages.it.performanceUnavailable);
  expect(readHistory).not.toHaveBeenCalled();

  expect(await api.toggleTracing(true)).toBe(true);
  expect(await api.toggleWatchdog(true)).toBe(true);
  expect(await api.saveSettings(settings())).toBe(true);
  expect(api.overview.value).toBeNull();
});

it('turns the tracing and the watchdog on, saves the settings and clears the history', async () => {
  vi.mocked(setTracing).mockResolvedValueOnce({ enabled: false, running: false });
  vi.mocked(setWatchdog).mockResolvedValueOnce({ enabled: true, applied: false });
  const changed = { ...settings(), notify: false };
  vi.mocked(savePerformanceSettings).mockResolvedValueOnce(changed);
  const { api } = mounted();
  await flushPromises();

  expect(await api.toggleTracing(false)).toBe(true);
  expect(api.overview.value?.service).toEqual({ enabled: false, running: false });
  expect(await api.toggleWatchdog(true)).toBe(true);
  expect(api.overview.value?.watchdog).toEqual({ enabled: true, applied: false });
  expect(await api.saveSettings(changed)).toBe(true);
  expect(api.overview.value?.settings.notify).toBe(false);
  expect(await api.clear()).toBe(true);
  expect(clearHistory).toHaveBeenCalledOnce();
  expect(readPerformance).toHaveBeenCalledTimes(2);
});

it('runs one action at a time and reports the one that fails', async () => {
  let finish: (value: { enabled: boolean; running: boolean }) => void = () => undefined;
  vi.mocked(setTracing).mockReturnValueOnce(
    new Promise((resolve) => {
      finish = resolve;
    }),
  );
  const { api } = mounted();
  await flushPromises();
  const first = api.toggleTracing(true);
  expect(api.busy.value).toBe('tracing');
  expect(await api.toggleWatchdog(true)).toBe(false);
  expect(setWatchdog).not.toHaveBeenCalled();
  finish({ enabled: true, running: true });
  expect(await first).toBe(true);
  expect(api.busy.value).toBeNull();

  vi.mocked(savePerformanceSettings).mockRejectedValueOnce(new Error('Launcher unavailable'));
  expect(await api.saveSettings(settings())).toBe(false);
  expect(api.error.value).toBe(messages.it.launcherUnavailable);
});
