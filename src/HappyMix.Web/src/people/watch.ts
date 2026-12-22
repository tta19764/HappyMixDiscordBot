import type { WatchTitle } from '@/api/generated';

/** The same title on two lists: its place in the catalog when it has one, otherwise the name. */
export const titleKey = ({ source, externalId, kind, title }: WatchTitle) =>
  source && externalId ? `${source}:${externalId}` : `${kind}:${title.trim().toLocaleUpperCase()}`;

const order = { watching: 0, planned: 1, watched: 2, dropped: 3 };

export interface Suggestion {
  title: WatchTitle;
  groups: string[];
}

/** What one's groups watch and one's own list doesn't have, once each, what they watch now first. */
export function suggestions(mine: WatchTitle[], lists: { group: string; titles: WatchTitle[] }[]): Suggestion[] {
  const known = new Set(mine.map(titleKey));
  const found = new Map<string, Suggestion>();
  for (const { group, titles } of lists)
    for (const title of titles) {
      const key = titleKey(title);
      if (known.has(key)) continue;
      const before = found.get(key);
      if (!before) found.set(key, { title, groups: [group] });
      else
        found.set(key, {
          title: order[title.status] < order[before.title.status] ? title : before.title,
          groups: [...before.groups, group],
        });
    }
  return [...found.values()].sort(
    (one, other) =>
      order[one.title.status] - order[other.title.status] || one.title.title.localeCompare(other.title.title),
  );
}
