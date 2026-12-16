import { ContractError, type Page } from '../integration/contracts';

type Topic = {
  id: string;
  progress: { due: number; learned: number; mastered: number };
};

export async function fetchAllTopics<T extends Topic>(
  fetchPage: (page: number) => Promise<Page<T>>,
) {
  const first = await fetchPage(1);
  const items = [...first.items];
  for (let page = 2; page <= Math.ceil(first.total / first.size); page++) {
    const next = await fetchPage(page);
    if (next.total !== first.total || next.page !== page || next.size !== first.size)
      throw new ContractError('pagination');
    items.push(...next.items);
  }
  if (items.length !== first.total || new Set(items.map((item) => item.id)).size !== first.total)
    throw new ContractError('pagination');

  return items;
}

export function sortTopics<T extends Topic>(
  items: readonly T[],
  field: keyof Topic['progress'] = 'due',
  ascending = false,
) {
  // Ties keep the default priority, then the API's name and ID order.
  return [...items].sort(
    ({ progress: a }, { progress: b }) =>
      (ascending ? a[field] - b[field] : b[field] - a[field]) ||
      b.due - a.due ||
      b.learned - a.learned ||
      b.mastered - a.mastered,
  );
}
