import { mount } from '@vue/test-utils';
import { beforeEach, expect, it } from 'vitest';
import PerformanceChart from '@/components/performance/PerformanceChart.vue';
import { setLocale } from '@/i18n';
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

it('writes the memory in megabytes, dates the month by day and says when it has no values', async () => {
  const wrapper = mount(PerformanceChart, {
    props: { points: history(), metric: 'memory', range: 'month' },
  });
  expect(wrapper.get('[data-testid="chart_memory_top"]').text()).toBe('130 MB');
  expect(wrapper.get('[data-testid="chart_memory_scale"]').text()).toMatch(/^192 MB/);
  expect(wrapper.get('.chart_axis span').text()).toMatch(/Dec/);

  await wrapper.setProps({ points: [] });
  expect(wrapper.find('svg').exists()).toBe(false);
  expect(wrapper.text()).toContain('No values in the period');
});
