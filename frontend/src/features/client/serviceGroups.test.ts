import { expect, it } from 'vitest';
import { groupServices } from './serviceGroups';

it('groups available services by category ID and puts unclassified services last', () => {
  const service = {
    name: 'Осмотр',
    description: '',
    price: 100,
    durationMinutes: 30,
    isAvailable: true,
  };
  const groups = groupServices([
    { ...service, id: 1, categoryId: null, categoryName: null },
    { ...service, id: 2, categoryId: 20, categoryName: 'Диагностика' },
    { ...service, id: 3, categoryId: 20, categoryName: 'Диагностика' },
    { ...service, id: 4, categoryId: 30, categoryName: 'Диагностика' },
    { ...service, id: 5, categoryId: 40, categoryName: 'Скрытый раздел', isAvailable: false },
  ]);
  expect(
    groups.map(({ id, name, services }) => [id, name, services.map((item) => item.id)]),
  ).toEqual([
    [20, 'Диагностика', [2, 3]],
    [30, 'Диагностика', [4]],
    [null, 'Без раздела', [1]],
  ]);
});
