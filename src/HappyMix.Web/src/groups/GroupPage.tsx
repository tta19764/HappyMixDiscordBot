import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { type GroupPage as Group, setGroupSharing } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { colorOf } from '@/components/colorOf';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, LinkButton } from '@/components/ui';
import type { Season } from '@/features/seasons';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Avatars, BackLink, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { GamesTab } from './GamesTab';
import { JoinButton, Tags } from './GroupsPage';
import { MembersTab } from './MembersTab';
import { NotificationsTab } from './NotificationsTab';
import { Overview } from './Overview';
import { PlanTab } from './PlanTab';
import { Toggle, useGroupChange } from './parts';
import { isMine } from './rules';
import { SettingsPage } from './SettingsPage';
import { StatsTab } from './StatsTab';
import { type GroupTab, GroupTile, groupCover, groupHref } from './tile';
import { WatchlistTab } from './WatchlistTab';

const tabs: [GroupTab | undefined, TextKey][] = [
  [undefined, 'Grp_Overview'],
  ['plan', 'Area_Plan'],
  ['members', 'Members_Title'],
  ['games', 'Area_Games'],
  ['watchlist', 'Watch_Title'],
  ['stats', 'Stat_Title'],
  ['notifications', 'Note_Title'],
];

/** The watchlist is for groups that watch things, stats for games that have them. */
const available = (group: Group, tab: GroupTab | undefined) =>
  tab === 'watchlist'
    ? group.hasWatchlist
    : tab === 'stats'
      ? group.statsGames.length > 0
      : tab !== 'notifications' || isMine(group) || group.canManage;

export function GroupPage({
  groupId,
  tab,
  season,
}: {
  groupId: string;
  tab: string | undefined;
  /** The FACEIT season of the Counter-Strike 2 stats. */
  season?: Season;
}) {
  const t = useText();
  const { server, queries } = useServer();
  return (
    <>
      <BackLink href={`/app/servers/${server.id}/groups`}>{t('Groups_All')}</BackLink>
      <Loaded query={useQuery(queries.group(groupId))} skeleton="mt-2 h-96">
        {(group) => (
          <>
            <Header group={group} tab={tab} />
            {isMine(group) || group.canSeeMembers ? (
              <Tabs group={group} tab={tab} season={season} />
            ) : (
              <Card className="mt-5 space-y-3 p-5">
                <h2 className="text-heading font-semibold">{t('Members_Title')}</h2>
                <p className="text-text-muted">{t.count('Grp_Outside', group.memberCount)}</p>
                <Avatars ids={[group.organizerId]} />
              </Card>
            )}
          </>
        )}
      </Loaded>
    </>
  );
}

function Header({ group, tab }: { group: Group; tab: string | undefined }) {
  const t = useText();
  const { server } = useServer();
  const [sharing, setSharing] = useState(false);
  const image = groupCover(server.id, group);
  return (
    <Card className="mt-2 overflow-hidden">
      <div className={cn(image ? 'h-28 md:h-48' : 'h-2', !image && colorOf(group.id))}>
        {image && <img src={image} alt="" className="size-full object-cover" />}
      </div>
      <div className="flex flex-wrap items-start gap-4 p-4 md:p-5">
        <GroupTile
          server={server.id}
          group={group}
          className={cn('size-14 text-heading md:size-16', image && '-mt-10 ring-4 ring-surface md:-mt-12')}
        />
        <div className="min-w-0 flex-1 basis-64 space-y-2">
          <h1 className="text-[1.375rem]/8 font-semibold wrap-anywhere md:text-[1.75rem]/9">{group.name}</h1>
          {group.description && <p className="max-w-prose text-text-muted">{group.description}</p>}
          <Tags tags={group.tags}>
            <Badge tone={group.open ? 'good' : 'plain'}>{t(group.open ? 'Grp_Open' : 'Grp_ByInvitation')}</Badge>
          </Tags>
        </div>
        <div className="flex flex-wrap gap-2 max-md:w-full">
          {isMine(group) ? (
            <LinkButton
              variant="primary"
              href={`/app/servers/${server.id}/events/new?groupId=${group.id}`}
              className="max-md:flex-1"
            >
              <Icon name="plus" />
              {t('Grp_PlanEvent')}
            </LinkButton>
          ) : (
            <JoinButton group={group} primary className="max-md:flex-1" />
          )}
          {group.sharing && (
            <Button onClick={() => setSharing(true)} className="max-md:flex-1">
              {t('Grp_Share')}
            </Button>
          )}
          {group.canManage && (
            <LinkButton
              href={groupHref(server.id, group.id, 'settings')}
              aria-current={tab === 'settings' ? 'page' : undefined}
              className="aria-[current=page]:border-brand max-md:flex-1"
            >
              <Icon name="settings" />
              {t('Settings')}
            </LinkButton>
          )}
        </div>
      </div>
      <Sharing group={group} open={sharing} close={() => setSharing(false)} />
    </Card>
  );
}

function Sharing({ group, open, close }: { group: Group; open: boolean; close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const { queryKey } = queries.group(group.id);
  const change = useGroupChange<{ playing: boolean; stats: boolean }>({
    send: (body) => setGroupSharing({ path: { guildId: server.id, groupId: group.id }, body, throwOnError: true }),
    show: (sharing, set) => set({ queryKey }, (page) => ({ ...page, sharing })),
  });
  const now = group.sharing ?? { playing: false, stats: false };
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Grp_Share')}
      description={t('Grp_ShareLead')}
      footer={
        <Button className="w-full" onClick={close}>
          {t('Close')}
        </Button>
      }
    >
      <div className="divide-y divide-border">
        <Toggle
          label={t('Grp_SharePlaying')}
          hint={t('Grp_SharePlayingHint')}
          checked={now.playing}
          onChange={(playing) => change.mutate({ ...now, playing })}
        />
        <Toggle
          label={t('Grp_ShareStats')}
          hint={t('Grp_ShareStatsHint')}
          checked={now.stats}
          onChange={(stats) => change.mutate({ ...now, stats })}
        />
      </div>
      <p className="mt-4 text-small text-text-muted">
        {t('Grp_ShareAccounts')}{' '}
        <AppLink href={`/app/servers/${server.id}/my-games`} className="underline underline-offset-3 hover:text-text">
          {t('Games_Title')}
        </AppLink>
      </p>
    </Sheet>
  );
}

function Tabs({ group, tab, season }: { group: Group; tab: string | undefined; season: Season | undefined }) {
  const t = useText();
  const { server, queries } = useServer();
  const { data: votes } = useQuery(queries.votes);
  const waiting: Partial<Record<GroupTab, number>> = {
    plan: votes?.open.filter((vote) => vote.groupId === group.id && vote.canVote && vote.mine.length === 0).length ?? 0,
    members: group.canManage ? group.asking.length : 0,
    games: group.canManage ? group.suggestions.length : 0,
  };
  const open = tab === 'settings' && !group.canManage ? undefined : tab;
  const bar = useRef<HTMLElement>(null);
  // On a phone the open tab may be past the edge.
  // biome-ignore lint/correctness/useExhaustiveDependencies: it moves when another tab opens.
  useEffect(() => {
    const current = bar.current?.querySelector<HTMLElement>('[aria-current=page]');
    if (bar.current && current)
      bar.current.scrollLeft = current.offsetLeft - (bar.current.clientWidth - current.clientWidth) / 2;
  }, [open]);
  return (
    <>
      <nav
        ref={bar}
        aria-label={group.name}
        className="no-scrollbar relative mt-5 mb-6 flex overflow-x-auto border-b border-border max-md:-mx-4 max-md:px-2"
      >
        {tabs
          .filter(([key]) => available(group, key))
          .map(([key, label]) => {
            const count = (key && waiting[key]) ?? 0;
            return (
              <Link
                key={label}
                to="/servers/$serverId/groups/$groupId/{-$tab}"
                params={{ serverId: server.id, groupId: group.id, tab: key }}
                search={{ season }}
                resetScroll={false}
                aria-current={open === key ? 'page' : undefined}
                activeOptions={{ exact: true }}
                className={cn(
                  'flex min-h-10 shrink-0 items-center gap-2 border-b-2 border-transparent px-3.5 font-medium whitespace-nowrap text-text-muted transition-colors duration-120 hover:text-text max-md:min-h-11 max-md:px-3',
                  open === key && 'border-brand text-text',
                )}
              >
                {t(label)}
                {count > 0 && (
                  <span className="text-small font-semibold text-warn">
                    <span aria-hidden="true">{count}</span>
                    <span className="sr-only">, {t.count('WaitingCount', count)}</span>
                  </span>
                )}
              </Link>
            );
          })}
      </nav>
      <div key={open ?? 'overview'} className="page-in">
        <Tab group={group} tab={open} season={season} />
      </div>
    </>
  );
}

function Tab({ group, tab, season }: { group: Group; tab: string | undefined; season: Season | undefined }) {
  switch (tab) {
    case 'plan':
      return <PlanTab group={group} />;
    case 'members':
      return <MembersTab group={group} />;
    case 'games':
      return <GamesTab group={group} />;
    case 'watchlist':
      return <WatchlistTab group={group} />;
    case 'stats':
      return <StatsTab group={group} season={season} />;
    case 'notifications':
      return <NotificationsTab group={group} />;
    case 'settings':
      return <SettingsPage group={group} />;
    default:
      return <Overview group={group} />;
  }
}
