import { Avatar } from '@/components/Avatar';
import { cn } from '@/lib/cn';

export type GroupTab = 'plan' | 'members' | 'games' | 'watchlist' | 'stats' | 'notifications' | 'settings';

export const groupHref = (server: string, group: string, tab?: GroupTab) =>
  `/app/servers/${server}/groups/${group}${tab ? `/${tab}` : ''}`;

export const groupImage = (server: string, group: { id: string; imageAt: string | null }) =>
  group.imageAt && `/groups/${server}/${group.id}/image?v=${Math.floor(Date.parse(group.imageAt) / 1000)}`;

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
