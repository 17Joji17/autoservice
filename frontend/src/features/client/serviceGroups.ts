import type { CatalogService } from '../../api/booking';

export function groupServices(services: CatalogService[]) {
  const groups = new Map<
    number | null,
    { id: number | null; name: string; services: CatalogService[] }
  >();
  for (const service of services) {
    if (!service.isAvailable) continue;
    const id = service.categoryId ?? null;
    const group = groups.get(id) ?? {
      id,
      name: service.categoryName ?? 'Без раздела',
      services: [],
    };
    group.services.push(service);
    groups.set(id, group);
  }
  return [...groups.values()].sort((a, b) => {
    if (a.id === null) return 1;
    if (b.id === null) return -1;
    return a.name.localeCompare(b.name, 'ru');
  });
}
