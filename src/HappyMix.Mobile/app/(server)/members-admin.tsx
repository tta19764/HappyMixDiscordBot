import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { MemberChoices, MemberChoicesList } from '@/api/generated';
import { memberFilters, off, shows } from '@/settings/members';
import { ChoiceToggles, StopSharing, useChoices } from '../../src/admin/Choices';
import { Head } from '../../src/admin/parts';
import { useServer, useText } from '../../src/server';
import {
  BackButton,
  Badge,
  Button,
  Empty,
  Facts,
  Input,
  Loaded,
  Picture,
  Rows,
  Screen,
  Segments,
  Sheet,
  Txt,
} from '../../src/ui';

/** What members show about themselves. */
export default function MembersAdmin() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.memberChoices);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to={'/settings' as Href} />
      <Head title={t('Mem_Title')} lead={t('Mem_Lead')} />
      <Loaded query={query}>{(data) => <Members data={data} />}</Loaded>
    </Screen>
  );
}

const pageSize = 50;

function Members({ data }: { data: MemberChoicesList }) {
  const t = useText();
  const { person } = useServer();
  const [filter, setFilter] = useState<(typeof memberFilters)[number]>('all');
  const [search, setSearch] = useState('');
  const [count, setCount] = useState(pageSize);
  // Kept by id, so the panel shows what was just saved.
  const [chosen, setChosen] = useState<string>();
  const words = search.trim().toLowerCase();
  const shown = data.members
    .filter(
      (member) =>
        shows(member, filter) &&
        (!words || person(member.userId).name.toLowerCase().includes(words) || member.userId === words),
    )
    .sort((one, other) => person(one.userId).name.localeCompare(person(other.userId).name));
  const member = data.members.find(({ userId }) => userId === chosen);
  return (
    <>
      <Segments
        value={filter}
        onChange={setFilter}
        options={memberFilters.map((value) => ({
          value,
          label: `${t(`Mem_Filter_${value}`)} (${data.members.filter((item) => shows(item, value)).length})`,
        }))}
      />
      <Input label={t('Mem_Search')} value={search} onChangeText={setSearch} />
      {!data.readsStatuses && (
        <Txt size="small" tone="muted">
          {t('Mem_NoStatuses')}
        </Txt>
      )}
      {shown.length === 0 ? (
        <Empty title={t('Mem_None')} />
      ) : (
        <Rows>
          {shown.slice(0, count).map((item) => (
            <Row key={item.userId} member={item} open={() => setChosen(item.userId)} />
          ))}
        </Rows>
      )}
      {shown.length > count && <Button onPress={() => setCount(count + pageSize)}>{t('Act_More')}</Button>}
      {member && (
        <Details key={member.userId} member={member} canChange={data.canChange} close={() => setChosen(undefined)} />
      )}
    </>
  );
}

function Row({ member, open }: { member: MemberChoices; open: () => void }) {
  const t = useText();
  const { person } = useServer();
  const { name, avatarUrl } = person(member.userId);
  const turnedOff = off(member);
  const names: Record<(typeof turnedOff)[number], string> = {
    play: t('Mem_Play'),
    steam: 'Steam',
    discord: 'Discord',
    stats: t('Mem_Stats'),
  };
  return (
    <Pressable
      accessibilityRole="button"
      onPress={open}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, padding: 12 }}
    >
      <Picture id={member.userId} name={name} url={avatarUrl} size={36} />
      <View style={{ flex: 1, gap: 2 }}>
        <Txt bold lines={1}>
          {name}
        </Txt>
        <Txt size="small" tone="subtle">
          {member.recorded
            ? t('Mem_Plays', member.recorded.name)
            : turnedOff.length
              ? t('Mem_TurnedOff', turnedOff.map((item) => names[item]).join(', '))
              : t('Mem_AllOn')}
        </Txt>
        {member.problem && <Badge tone="warn">{t('Mem_NotRecorded')}</Badge>}
      </View>
    </Pressable>
  );
}

function Details({ member, canChange, close }: { member: MemberChoices; canChange: boolean; close: () => void }) {
  const t = useText();
  const { person, format } = useServer();
  const [asking, setAsking] = useState(false);
  const choices = useChoices(member);
  const time = (at: string) => `${format.day(at)}, ${format.time(at)}`;
  const { recorded } = member;
  if (asking) return <StopSharing member={member} choices={choices} open close={() => setAsking(false)} />;
  return (
    <Sheet open close={close} title={person(member.userId).name}>
      <Txt size="small" tone="muted">
        {t(canChange ? 'Mem_OwnerNote' : 'Mem_ViewNote')}
      </Txt>
      <ChoiceToggles member={member} choices={choices} canChange={canChange} stopSharing={() => setAsking(true)} />
      <Facts
        facts={[
          [t('Mem_DiscordShows'), member.discordShows.join(', ') || t('Mem_Nothing')],
          [
            t('Mem_Records'),
            recorded
              ? t(
                  'Mem_RecordsNow',
                  recorded.name,
                  [recorded.fromSteam && 'Steam', recorded.fromDiscord && 'Discord'].filter(Boolean).join(' + '),
                  time(recorded.since),
                )
              : t('Mem_Nothing'),
          ],
          [
            t('Mem_Steam'),
            member.steamAccounts === 0
              ? t('Mem_NoSteam')
              : t(member.steamVerified ? 'Mem_SteamVerified' : 'Mem_SteamPlain', member.steamAccounts),
          ],
          [t('Mem_HiddenGames'), String(member.hiddenGames)],
          [t('Mem_Groups'), t('Mem_GroupsCount', member.tellsGroups, member.hearsGroups)],
          [t('Mem_Quiet'), member.quietUntil ? t('Mem_QuietUntil', time(member.quietUntil)) : t('Mem_QuietNo')],
        ]}
      />
      <Button
        onPress={() => {
          close();
          router.push({ pathname: '/member-record', params: { id: member.userId } });
        }}
      >
        {t('Mem_Everything')}
      </Button>
    </Sheet>
  );
}
