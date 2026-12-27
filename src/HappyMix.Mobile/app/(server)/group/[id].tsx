import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type GroupPage, type GroupSharingChoice, setGroupSharing } from '@/api/generated';
import { readSeason, type Season } from '@/features/seasons';
import { isMine } from '@/groups/rules';
import { useGroupChange } from '../../../src/changes';
import { Games } from '../../../src/group/Games';
import { Members } from '../../../src/group/Members';
import { Messages } from '../../../src/group/Messages';
import { Overview } from '../../../src/group/Overview';
import { Plan } from '../../../src/group/Plan';
import { Cover, GroupTile, JoinButton, Tags } from '../../../src/group/parts';
import { Stats } from '../../../src/group/Stats';
import { Watchlist } from '../../../src/group/Watchlist';
import { useServer, useText } from '../../../src/server';
import {
  BackButton,
  Badge,
  Button,
  Card,
  Loaded,
  Screen,
  Section,
  Segments,
  Sheet,
  Toggle,
  Txt,
} from '../../../src/ui';

const tabs = {
  overview: 'Grp_Overview',
  plan: 'Area_Plan',
  members: 'Members_Title',
  games: 'Area_Games',
  stats: 'Stat_Title',
  watchlist: 'Watch_Title',
  messages: 'Note_Title',
} as const;
type Tab = keyof typeof tabs;

export default function Group() {
  const { queries } = useServer();
  const { id, tab, season: from } = useLocalSearchParams<{ id: string; tab?: string; season?: string }>();
  const [season, setSeason] = useState(readSeason(from));
  const query = useQuery(queries.group(id));
  const week = useQuery({ ...queries.groupWeek(id), enabled: false });
  const watchlist = useQuery({ ...queries.watchlist(id), enabled: false });
  const stats = useQuery({ ...queries.groupStats(id, season), enabled: false });
  return (
    <Screen
      onRefresh={() =>
        Promise.all([query, ...[week, watchlist, stats].filter(({ data }) => data)].map((item) => item.refetch()))
      }
    >
      <BackButton to="/groups" />
      <Loaded query={query}>
        {(group) => <Page key={`${group.id}-${tab}`} group={group} asked={tab} season={season} onSeason={setSeason} />}
      </Loaded>
    </Screen>
  );
}

function Page({
  group,
  asked = '',
  season,
  onSeason,
}: {
  group: GroupPage;
  asked?: string;
  /** The FACEIT season of the Counter-Strike 2 stats, kept while other tabs are open. */
  season: Season | undefined;
  onSeason: (season: Season | undefined) => void;
}) {
  const t = useText();
  const { queries, person } = useServer();
  const { data: votes } = useQuery(queries.votes);
  const [chosen, setTab] = useState<Tab>(asked in tabs ? (asked as Tab) : 'overview');
  const mine = isMine(group);
  const inside = mine || group.canSeeMembers;
  const waiting: Partial<Record<Tab, number>> = {
    plan: votes?.open.filter((vote) => vote.groupId === group.id && vote.canVote && vote.mine.length === 0).length,
    members: group.canManage ? group.asking.length : 0,
    games: group.canManage ? group.suggestions.length : 0,
  };
  const shown = (Object.keys(tabs) as Tab[]).filter((tab) =>
    tab === 'watchlist'
      ? group.hasWatchlist
      : tab === 'stats'
        ? group.statsGames.length > 0
        : tab !== 'messages' || mine,
  );
  // A tab can go away while it is open.
  const tab = shown.includes(chosen) ? chosen : 'overview';
  return (
    <>
      <Header group={group} />
      {inside ? (
        <>
          <Segments
            value={tab}
            onChange={setTab}
            options={shown.map((value) => ({
              value,
              label: `${t(tabs[value])}${waiting[value] ? ` (${waiting[value]})` : ''}`,
            }))}
          />
          {tab === 'overview' && <Overview group={group} votes={votes?.open} />}
          {tab === 'plan' && <Plan group={group} votes={votes} />}
          {tab === 'members' && <Members group={group} />}
          {tab === 'games' && <Games group={group} />}
          {tab === 'watchlist' && <Watchlist groupId={group.id} />}
          {tab === 'messages' && <Messages group={group} />}
          {tab === 'stats' && <Stats group={group} season={season} onSeason={onSeason} />}
        </>
      ) : (
        <Section title={t('Members_Title')}>
          <Txt tone="muted">{t.count('Grp_Outside', group.memberCount)}</Txt>
          <Txt size="small" tone="subtle">
            {`${t('Ev_Organizer')}: ${person(group.organizerId).name}`}
          </Txt>
        </Section>
      )}
    </>
  );
}

function Header({ group }: { group: GroupPage }) {
  const t = useText();
  const [sharing, setSharing] = useState(false);
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      <Cover group={group} height={120} />
      <View style={{ padding: 16, gap: 12 }}>
        <View style={{ flexDirection: 'row', gap: 14, alignItems: 'center' }}>
          <GroupTile group={group} size={56} />
          <Txt size="title" style={{ flex: 1 }}>
            {group.name}
          </Txt>
        </View>
        {group.description && <Txt tone="muted">{group.description}</Txt>}
        <Badge tone={group.open ? 'good' : 'plain'}>{t(group.open ? 'Grp_Open' : 'Grp_ByInvitation')}</Badge>
        <Tags tags={group.tags} />
        {isMine(group) ? (
          <>
            <Button
              icon="calendar"
              onPress={() => router.push({ pathname: '/new-event', params: { groupId: group.id } })}
            >
              {t('Grp_PlanEvent')}
            </Button>
            <Button icon="votes" onPress={() => router.push({ pathname: '/new-vote', params: { groupId: group.id } })}>
              {t('Vote_Start')}
            </Button>
          </>
        ) : (
          group.open && <JoinButton group={group} />
        )}
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {group.sharing && (
            <Button style={{ flex: 1 }} onPress={() => setSharing(true)}>
              {t('Grp_Share')}
            </Button>
          )}
          {group.canManage && (
            <Button
              style={{ flex: 1 }}
              icon="settings"
              onPress={() => router.push({ pathname: '/group-settings', params: { id: group.id } })}
            >
              {t('Settings')}
            </Button>
          )}
        </View>
      </View>
      {group.sharing && <Sharing group={group} now={group.sharing} open={sharing} close={() => setSharing(false)} />}
    </Card>
  );
}

function Sharing({
  group,
  now,
  open,
  close,
}: {
  group: GroupPage;
  now: GroupSharingChoice;
  open: boolean;
  close: () => void;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const change = useGroupChange<GroupSharingChoice>({
    send: (body) => setGroupSharing({ path: { guildId: server.id, groupId: group.id }, body, throwOnError: true }),
    show: (sharing, set) => set(queries.group(group.id), (page) => ({ ...page, sharing })),
  });
  return (
    <Sheet open={open} close={close} title={t('Grp_Share')}>
      <Txt size="small" tone="muted">
        {t('Grp_ShareLead')}
      </Txt>
      <Toggle
        label={t('Grp_SharePlaying')}
        hint={t('Grp_SharePlayingHint')}
        value={now.playing}
        onChange={(playing) => change.mutate({ ...now, playing })}
      />
      <Toggle
        label={t('Grp_ShareStats')}
        hint={t('Grp_ShareStatsHint')}
        value={now.stats}
        onChange={(stats) => change.mutate({ ...now, stats })}
      />
      <Button
        onPress={() => {
          close();
          router.push('/my-games');
        }}
      >
        {t('Games_Title')}
      </Button>
    </Sheet>
  );
}
