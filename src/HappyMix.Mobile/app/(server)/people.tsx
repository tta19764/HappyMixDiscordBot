import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { MembersGame, PresenceState, ServerMember, ServerMembers } from '@/api/generated';
import { fits, type MemberView, offered } from '@/server/members';
import { RiotNotice } from '../../src/games/Rank';
import { PlayedGame } from '../../src/logos';
import { Badges, NowLines, RankFacts } from '../../src/person';
import { BackedCard } from '../../src/profile/CardHead';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Button,
  Card,
  Empty,
  Input,
  Loaded,
  PersonName,
  PersonRow,
  Picture,
  Rows,
  Screen,
  Segments,
  Txt,
} from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

const tabs = { everyone: 'Ppl_Everyone', games: 'Ppl_Games', birthdays: 'Ppl_Birthdays' } as const;
type Tab = keyof typeof tabs;

export default function People() {
  const t = useText();
  const { queries } = useServer();
  const [tab, setTab] = useState<Tab>('everyone');
  const members = useQuery({ ...queries.members, enabled: tab === 'everyone' });
  return (
    <Screen onRefresh={tab === 'everyone' ? members.refetch : undefined}>
      <BackButton to="/more" />
      <Txt size="title">{t('Members_Title')}</Txt>
      <Segments
        value={tab}
        onChange={setTab}
        options={(Object.keys(tabs) as Tab[]).map((value) => ({ value, label: t(tabs[value]) }))}
      />
      {tab === 'everyone' && <Loaded query={members}>{(page) => <Everyone page={page} />}</Loaded>}
      {tab === 'games' && <Games />}
      {tab === 'birthdays' && <Birthdays />}
    </Screen>
  );
}

const atOnce = 40;

function Everyone({ page }: { page: ServerMembers }) {
  const t = useText();
  const { person, format } = useServer();
  const [view, setView] = useState<MemberView>('all');
  const [text, setText] = useState('');
  const search = text.trim().toLocaleLowerCase();
  const found = page.members.filter(
    (member) => fits(member, view) && person(member.userId).name.toLocaleLowerCase().includes(search),
  );
  return (
    <>
      <Input label={t('Ppl_Find')} value={text} onChangeText={setText} />
      <Segments
        value={view}
        onChange={setView}
        options={offered(page.members, page.readsPresence, view).map(({ view: value, count }) => ({
          value,
          label: `${t(`Ppl_Show_${value}`)} ${format.number(count)}`,
        }))}
      />
      {found.length === 0 && <Empty title={t('Ppl_NobodyFound')} />}
      {found.slice(0, atOnce).map((member) => (
        <Member key={member.userId} member={member} presence={page.readsPresence} />
      ))}
      {found.length > atOnce && (
        <Txt size="small" tone="subtle">
          {`+${format.number(found.length - atOnce)}`}
        </Txt>
      )}
      {found.slice(0, atOnce).some((member) => member.lol?.tier) && <RiotNotice />}
    </>
  );
}

function Member({ member, presence }: { member: ServerMember; presence: boolean }) {
  const t = useText();
  const colors = useColors();
  const { person, session } = useServer();
  const { name, avatarUrl } = person(member.userId);
  const dots: Record<PresenceState, string> = {
    online: colors.mint,
    away: colors.warn,
    busy: colors.danger,
    offline: colors.borderStrong,
  };
  return (
    <Pressable
      accessibilityRole="link"
      onPress={() => router.push({ pathname: '/person/[id]', params: { id: member.userId } })}
    >
      <BackedCard card={member} plain={56} tall={56} low>
        <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <View style={{ marginTop: -36, alignSelf: 'flex-start' }}>
            <Picture id={member.userId} name={name} url={avatarUrl} size={56} />
          </View>
          <View style={{ flex: 1 }}>
            <PersonName id={member.userId} bold after={member.userId === session.userId ? ` (${t('Plan_You')})` : ''} />
            {presence && (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <View style={{ width: 9, height: 9, borderRadius: 5, backgroundColor: dots[member.presence] }} />
                <Txt size="small" tone={member.full ? 'text' : 'subtle'}>
                  {t(`Ppl_Presence_${member.presence}`)}
                </Txt>
              </View>
            )}
          </View>
        </View>
        <Badges card={member} roles={3} />
        <NowLines card={member} />
        <RankFacts card={member} placed />
        {member.favorite && (
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <PlayedGame url={member.favorite.imageUrl} />
            <Txt size="small" style={{ flex: 1 }} lines={1}>
              {member.favorite.name}
            </Txt>
          </View>
        )}
      </BackedCard>
    </Pressable>
  );
}

const answers = [
  ['want', 'Grp_Want', 'good'],
  ['can', 'Grp_Can', 'info'],
  ['wont', 'Grp_Wont', 'plain'],
] as const;
const namesShown = 6;

function Games() {
  const t = useText();
  const { queries, format } = useServer();
  const [all, setAll] = useState(false);
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const query = useQuery({ ...queries.membersGames(all, search), placeholderData: keepPreviousData });
  return (
    <>
      <Input label={t('Ppl_FindGame')} value={text} onChangeText={setText} />
      <Segments
        value={all ? 'all' : 'wanted'}
        onChange={(value) => setAll(value === 'all')}
        options={[
          { value: 'wanted', label: t('Ppl_Wanted') },
          { value: 'all', label: t('Ppl_AllGames') },
        ]}
      />
      <Loaded query={query}>
        {({ games, total }) =>
          games.length === 0 ? (
            <Empty title={t(search ? 'Ppl_NoGames' : 'Ppl_NoGamesYet')} body={t('Ppl_NoGamesBody')} />
          ) : (
            <>
              {games.map((game) => (
                <Game key={game.name} game={game} />
              ))}
              {total > games.length && (
                <Txt size="small" tone="subtle">
                  {t('Ppl_FirstOf', format.number(games.length), format.number(total))}
                </Txt>
              )}
            </>
          )
        }
      </Loaded>
      <Button icon="games" onPress={() => router.push('/my-games')}>
        {t('Ppl_MyGames')}
      </Button>
    </>
  );
}

function Game({ game }: { game: MembersGame }) {
  const t = useText();
  const { person } = useServer();
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
        <Picture id={game.name} name={game.name} url={game.imageUrl} size={40} square />
        <Txt bold style={{ flex: 1 }}>
          {game.name}
        </Txt>
      </View>
      {answers.map(
        ([key, label, tone]) =>
          game[key].length > 0 && (
            <View key={key} style={{ flexDirection: 'row', gap: 10 }}>
              <Badge tone={tone}>{`${t(label)} ${game[key].length}`}</Badge>
              <Txt size="small" tone="muted" style={{ flex: 1 }}>
                {game[key]
                  .slice(0, namesShown)
                  .map((id) => person(id).name)
                  .join(', ')}
                {game[key].length > namesShown && ` +${game[key].length - namesShown}`}
              </Txt>
            </View>
          ),
      )}
    </Card>
  );
}

function Birthdays() {
  const t = useText();
  const { queries, format } = useServer();
  return (
    <Loaded query={useQuery(queries.birthdays)}>
      {(list) =>
        list.length === 0 ? (
          <Empty title={t('Ppl_NoBirthdays')} />
        ) : (
          <Rows>
            {list.map(({ userId, birthday: { month, day, inDays } }) => (
              <View key={userId} style={{ paddingHorizontal: 14, paddingVertical: 8 }}>
                <PersonRow id={userId} note={format.dayMonth(new Date(Date.UTC(2024, month - 1, day, 12)))}>
                  <Badge tone={inDays === 0 ? 'warn' : 'plain'}>
                    {inDays === 0 ? t('Bday_Today') : inDays === 1 ? t('Bday_Tomorrow') : t.count('Bday_In', inDays)}
                  </Badge>
                </PersonRow>
              </View>
            ))}
          </Rows>
        )
      }
    </Loaded>
  );
}
