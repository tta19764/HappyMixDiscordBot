import { Menu } from '@base-ui/react/menu';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { serversQuery } from '@/api/queries';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { menuItem, menuPopup } from '@/components/menu';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useServer } from './ServerContext';

/** The server's name; with several servers it opens the list. */
export function ServerSwitcher({ compact = false }: { compact?: boolean }) {
  const t = useText();
  const { server } = useServer();
  const { data: servers = [] } = useQuery(serversQuery);
  const name = (
    <>
      <Avatar id={server.id} name={server.name} url={server.iconUrl} />
      <span className="min-w-0 flex-1 text-left">
        <span className="block truncate text-body font-medium">{server.name}</span>
        {!compact && (
          <span className="block text-caption text-side-muted">{t.count('Members', server.memberCount)}</span>
        )}
      </span>
    </>
  );
  const row = 'flex min-h-11 w-full min-w-0 items-center gap-3 rounded-control px-2 py-1.5';
  if (servers.length < 2) return <div className={row}>{name}</div>;
  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`${t('SwitchServer')}: ${server.name}`}
        className={cn(
          row,
          'icon-host transition-colors duration-120',
          compact ? 'hover:bg-hover' : 'hover:bg-side-hover',
        )}
      >
        {name}
        <Icon name="switch" className="text-side-muted" />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner sideOffset={4} align="start" className="z-50">
          <Menu.Popup className={menuPopup}>
            {servers.map((item) => (
              <Menu.LinkItem
                key={item.id}
                className={menuItem}
                closeOnClick
                render={<Link to="/servers/$serverId" params={{ serverId: item.id }} />}
              >
                <Avatar id={item.id} name={item.name} url={item.iconUrl} className="size-6" />
                <span className="flex-1 truncate">{item.name}</span>
                {item.id === server.id && <Icon name="check" className="size-4" />}
              </Menu.LinkItem>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
