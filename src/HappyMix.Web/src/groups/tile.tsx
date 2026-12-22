import { Avatar } from '@/components/Avatar';
import { cn } from '@/lib/cn';

export type GroupTab = 'plan' | 'members' | 'games' | 'watchlist' | 'stats' | 'notifications' | 'settings';

export const groupHref = (server: string, group: string, tab?: GroupTab) =>
  `/app/servers/${server}/groups/${group}${tab ? `/${tab}` : ''}`;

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

/** The group's picture, or its initials on its colour. */
export function GroupTile({
  server,
  group,
  className,
}: {
  server: string;
  group: { id: string; name: string; imageAt: string | null };
  className?: string;
}) {
  return (
    <Avatar
      id={group.id}
      name={group.name}
      url={groupImage(server, group)}
      className={cn('rounded-[6px]', className)}
    />
  );
}
