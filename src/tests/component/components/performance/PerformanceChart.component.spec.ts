import { mount } from '@vue/test-utils';
import { beforeEach, expect, it } from 'vitest';
import PerformanceChart from '@/components/performance/PerformanceChart.vue';
import { setLocale } from '@/i18n';
import { DAY_MS } from '@/utils/performance';
import { history } from '@/tests/fixtures/performance';

beforeEach(() => setLocale('en'));

it('draws the average and the highest reading with the peak, the scale and the period', () => {
  const wrapper = mount(PerformanceChart, {
    props: { points: history(), metric: 'cpu', range: 'day' },
  });

  expect(wrapper.get('figcaption strong').text()).toBe('Processor');
  expect(wrapper.get('[data-testid="chart_cpu_top"]').text()).toBe('4%');
  expect(wrapper.get('svg').attributes('aria-label')).toBe('Processor, Last 24 hours');
  expect(wrapper.get('.chart_average').attributes('points')).toBe('0,105 600,70');
  expect(
    wrapper
      .get('[data-testid="chart_cpu_scale"]')
      .findAll('li')
      .map((item) => item.text()),
  ).toEqual(['4%', '3%', '2%', '1%', '0%']);
  expect(wrapper.findAll('.chart_level')).toHaveLength(5);
  expect(wrapper.findAll('.chart_axis span')).toHaveLength(2);
  expect(wrapper.findAll('.chart_legend li').map((item) => item.text())).toEqual([
    'Average',
    'Highest',
  ]);
});

it('shows the values of the point closest to the pointer until it leaves', async () => {
  const wrapper = mount(PerformanceChart, {
    props: { points: history(), metric: 'cpu', range: 'day' },
    global: { stubs: { transition: false } },
  });
  const area = wrapper.get('[data-testid="chart_cpu_area"]');
  const reading = '[data-testid="chart_cpu_reading"]';
  area.element.getBoundingClientRect = () => ({ left: 100, width: 300 }) as DOMRect;
  expect(wrapper.find(reading).exists()).toBe(false);

  await area.trigger('pointermove', { clientX: 130 });
  expect(wrapper.get(reading).text()).toMatch(/Average 1%\s*Highest 3%/);
  expect(wrapper.get(reading).classes()).not.toContain('reading_box_late');

  await area.trigger('pointermove', { clientX: 390 });
  expect(wrapper.get(reading).text()).toMatch(/Average 2%\s*Highest 4%/);
  expect(wrapper.get(reading).classes()).toContain('reading_box_late');

  await wrapper.setProps({ metric: 'memory' });
  expect(wrapper.get('[data-testid="chart_memory_reading"]').text()).toMatch(
    /120 MB\s*Highest 130 MB/,
  );

  await wrapper.setProps({ points: [] });
  expect(wrapper.find('[data-testid="chart_memory_reading"]').exists()).toBe(false);
});

it('hides the values when the pointer leaves the plot', async () => {
  const wrapper = mount(PerformanceChart, {
    props: { points: history(), metric: 'cpu', range: 'day' },
    global: { stubs: { transition: true } },
  });
  const area = wrapper.get('[data-testid="chart_cpu_area"]');
  area.element.getBoundingClientRect = () => ({ left: 0, width: 300 }) as DOMRect;
  await area.trigger('pointermove', { clientX: 10 });
  expect(wrapper.find('[data-testid="chart_cpu_reading"]').exists()).toBe(true);
  await area.trigger('pointerleave');
  expect(wrapper.find('[data-testid="chart_cpu_reading"]').exists()).toBe(false);

  area.element.getBoundingClientRect = () => ({ left: 0, width: 0 }) as DOMRect;
  await area.trigger('pointermove', { clientX: 10 });
  expect(wrapper.find('[data-testid="chart_cpu_reading"]').exists()).toBe(false);
});

it('writes the memory in megabytes, dates a long period by day and says when it has no values', async () => {
  const wrapper = mount(PerformanceChart, {
    props: {
      points: history().map((point, index) => ({ ...point, at: point.at + index * 2 * DAY_MS })),
      metric: 'memory',
      range: 'boot',
    },
  });
  expect(wrapper.get('[data-testid="chart_memory_top"]').text()).toBe('130 MB');
  expect(wrapper.get('[data-testid="chart_memory_scale"]').text()).toMatch(/^192 MB/);
  expect(wrapper.get('.chart_axis span').text()).toMatch(/Dec/);

  await wrapper.setProps({ points: [] });
  expect(wrapper.find('svg').exists()).toBe(false);
  expect(wrapper.text()).toContain('No values in the period');
});
