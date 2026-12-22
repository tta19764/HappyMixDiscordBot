type Area = 'full' | 'main' | 'side';
export type Row<T> = { kind: 'full'; item: T } | { kind: 'columns' | 'main' | 'side'; items: T[] };

/**
 * Turns the member's order into rows: a full-width block is its own row, and blocks between two of them share a row with a
 * wide and a narrow column (or one kind of column when only that kind is there).
 */
export function arrange<T>(items: T[], areaOf: (item: T) => Area): Row<T>[] {
  const rows: Row<T>[] = [];
  let group: T[] = [];
  const close = () => {
    if (group.length === 0) return;
    const areas = new Set(group.map(areaOf));
    rows.push({ kind: areas.size > 1 ? 'columns' : areas.has('main') ? 'main' : 'side', items: group });
    group = [];
  };
  for (const item of items) {
    if (areaOf(item) === 'full') {
      close();
      rows.push({ kind: 'full', item });
    } else group.push(item);
  }
  close();
  return rows;
}
