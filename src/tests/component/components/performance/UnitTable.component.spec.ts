import { mount } from '@vue/test-utils';
import { beforeEach, expect, it } from 'vitest';
import UnitTable from '@/components/performance/UnitTable.vue';
import { setLocale } from '@/i18n';
import { overview } from '@/tests/fixtures/performance';

const units = overview().units.slice(2);

beforeEach(() => setLocale('it'));

const names = (wrapper: ReturnType<typeof mount>) =>
  wrapper.findAll('tbody .column_name').map((cell) => cell.text());

it('lists the services by memory with their peaks, processor, restarts and response', () => {
  const wrapper = mount(UnitTable, { props: { units, selected: 'machine' } });

  expect(names(wrapper)).toEqual(
    ['File', 'launcher', 'smbd'].map((name) => (name === 'launcher' ? 'Launcher' : name)),
  );
  const files = wrapper.get('[data-testid="unit_nas-file-manager"]');
  expect(files.findAll('td').map((cell) => cell.text())).toEqual([
    'File',
    '300 MB',
    '120 MB',
    '200 MB',
    '9%',
    '2',
    '2 s',
  ]);
  expect(wrapper.get('[data-testid="unit_launcher"] .column_response').text()).toBe('12 ms');
  expect(wrapper.get('[data-testid="unit_smbd"] .column_peakDay').text()).toBe('-');
  expect(wrapper.get('[data-testid="unit_smbd"] .column_response').text()).toBe('-');
});

it('sorts by a column, the other way round on a second click, and by name upwards', async () => {
  const wrapper = mount(UnitTable, { props: { units, selected: 'machine' } });

  await wrapper.get('[data-testid="unit_sort_cpu"]').trigger('click');
  expect(names(wrapper)).toEqual(['File', 'Launcher', 'smbd']);
  await wrapper.get('[data-testid="unit_sort_cpu"]').trigger('click');
  expect(names(wrapper)).toEqual(['smbd', 'Launcher', 'File']);
  expect(wrapper.get('th.column_cpu').attributes('aria-sort')).toBe('ascending');

  await wrapper.get('[data-testid="unit_sort_name"]').trigger('click');
  expect(names(wrapper)).toEqual(['File', 'Launcher', 'smbd']);
  for (const column of ['peakDay', 'peakAll', 'restarts', 'response']) {
    await wrapper.get(`[data-testid="unit_sort_${column}"]`).trigger('click');
    expect(wrapper.get(`th.column_${column}`).attributes('aria-sort')).toBe('descending');
  }
  expect(wrapper.get('th.column_name').attributes('aria-sort')).toBe('none');
});

it('chooses the unit whose history is shown, and says when nothing was recorded', async () => {
  const wrapper = mount(UnitTable, { props: { units, selected: 'smbd' } });
  expect(wrapper.get('[data-testid="unit_smbd"]').classes()).toContain('selected');
  await wrapper.get('[data-testid="unit_show_launcher"]').trigger('click');
  await wrapper.get('[data-testid="unit_nas-file-manager"] .column_cpu').trigger('click');
  expect(wrapper.emitted('select')).toEqual([['launcher'], ['nas-file-manager']]);

  await wrapper.setProps({ units: [] });
  expect(wrapper.text()).toContain('Nessun valore registrato');
});
