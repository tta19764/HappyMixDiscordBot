import type { GamePreference, GroupCard as Group, GroupPage, GroupPageGame, WatchTitle } from '@/api/generated';

export const groupViews = ['mine', 'open', 'all'] as const;
export type GroupView = (typeof groupViews)[number];

export const isMine = (group: Pick<Group, 'relation'>) => group.relation === 'member' || group.relation === 'organizer';

export function findGroups(groups: Group[], view: GroupView, text: string) {
  const search = text.trim().toLocaleLowerCase();
  return groups.filter(
    (group) =>
      group.relation !== 'invited' &&
      (view === 'all' || (view === 'mine' ? isMine(group) : group.open && !isMine(group))) &&
      [group.name, group.description, ...group.tags, ...group.games].join('\n').toLocaleLowerCase().includes(search),
  );
}

/** A member has one answer per game. */
export const marked = (game: GroupPageGame, me: string, mark: GamePreference): GroupPageGame => {
  const others = (ids: string[]) => ids.filter((id) => id !== me);
  const next = { ...game, want: others(game.want), can: others(game.can), wont: others(game.wont) };
  return { ...next, [mark]: [...next[mark], me] };
};

/** The one next thing to do with a title. */
export function nextStep(title: Pick<WatchTitle, 'status' | 'kind' | 'episode' | 'season' | 'seasons'>) {
  if (title.status === 'planned' || title.status === 'dropped') return 'start';
  if (title.status === 'watched') return undefined;
  if (title.kind === 'film') return 'film';
  const season = title.seasons.find((item) => item.number === title.season);
  const last = title.seasons.every((item) => item.number <= title.season);
  return season && last && title.episode >= season.episodes ? 'last' : 'episode';
}

export const everyone = (group: Pick<GroupPage, 'organizerId' | 'members'>) => [
  ...new Set([group.organizerId, ...group.members]),
];

/** Where the API keeps a group. */
export const groupPath = (server: string, group: string) => `/api/v1/servers/${server}/groups/${group}`;

const picture = (server: string, group: string, kind: 'image' | 'background', at: string | null) =>
  at && `${groupPath(server, group)}/${kind}?v=${Math.floor(Date.parse(at) / 1000)}`;

export const groupImage = (server: string, group: { id: string; imageAt: string | null }) =>
  picture(server, group.id, 'image', group.imageAt);

/** The wide picture on top of the group's page and card: its background, or its main picture without one. */
export const groupCover = (
  server: string,
  group: { id: string; imageAt: string | null; backgroundAt: string | null },
) => picture(server, group.id, 'background', group.backgroundAt) ?? groupImage(server, group);
