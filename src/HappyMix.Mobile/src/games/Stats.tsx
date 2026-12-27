import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { GroupStatsCard, GroupStatsPage, StatNumber, StatsGame } from '@/api/generated';
import { gameNames, numberNames, numberText, rankOf, rate, roleName, states } from '@/groups/statNames';
import { together } from '@/groups/stats';
import { gameIcon, MapBadge, RoleIcon } from '../logos';
import { Select } from '../pickers';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Bar, Card, Empty, Facts, PersonName, Picture, Section, Segments, Txt } from '../ui';
import { RankPicture } from './Rank';
import { SeasonChanges } from './Season';

/** Which game's numbers show. */
export function GameChoice({
  games,
  value,
  onChange,
}: {
  games: StatsGame[];
  value: StatsGame;
  onChange: (game: StatsGame) => void;
}) {
  if (games.length < 2) return null;
  return (
    <Segments
      value={value}
      onChange={onChange}
      options={games.map((game) => ({ value: game, label: gameNames[game], icon: gameIcon(game, { size: 18 }) }))}
    />
  );
}

/** The picture of a hero, a champion or a CS2 map. Champions are drawn square, heroes wide. */
export function Pick({ url, name }: { url: string | null; name?: string | null }) {
  const colors = useColors();
  if (!url) return <MapBadge name={name} size={30} />;
  const square = url.includes('/champion/');
  return (
    <Image
      source={{ uri: url }}
      contentFit="cover"
      accessible={false}
      style={{ width: square ? 30 : 40, height: square ? 30 : 24, borderRadius: 3, backgroundColor: colors.surface2 }}
    />
  );
}

/** The last ten results, the newest on the right. */
function Form({ value }: { value: string }) {
  const t = useText();
  const colors = useColors();
  if (!value) return null;
  const results = [...value].slice(0, 10);
  const won = results.filter((result) => result === 'W').length;
  return (
    <View
      accessible
      accessibilityLabel={t('Stat_LastTen', won, results.length - won)}
      style={{ flexDirection: 'row', gap: 3 }}
    >
      {results.toReversed().map((result, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: results have only their order.
          key={index}
          style={{
            width: 6,
            height: 14,
            borderRadius: 1,
            backgroundColor: result === 'W' ? colors.mint : colors.danger,
            opacity: result === 'W' ? 1 : 0.6,
          }}
        />
      ))}
    </View>
  );
}

export function PlayerCard({ game, card }: { game: StatsGame; card: GroupStatsCard }) {
  const t = useText();
  const { person, format } = useServer();
  const { name, avatarUrl } = person(card.userId);
  const rank = rankOf(t, format, game, card);
  const winRate = card.winRate ?? (card.wins === null ? null : rate(card.wins, card.games));
  const numberOf = (kind: StatNumber) => card.numbers.find((item) => item.kind === kind)?.value ?? null;
  const partner = (pair: { first: string; second: string }) =>
    person(pair.first === card.userId ? pair.second : pair.first).name.split(' ')[0];
  const extra = [
    card.rankedGames > 0 && t('Stat_RankedGames', card.rankedGames),
    card.partyGames > 0 && t('Stat_PartyGames', card.partyGames),
    card.aramGames > 0 && t('Stat_AramGames', card.aramGames),
  ].filter(Boolean);
  return (
    <Card style={{ gap: 14 }}>
      <Pressable
        accessibilityRole="link"
        onPress={() => router.push({ pathname: '/person/[id]', params: { id: card.userId } })}
        style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}
      >
        <Picture id={card.userId} name={name} url={avatarUrl} size={40} />
        <View style={{ flex: 1 }}>
          <PersonName id={card.userId} />
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <RoleIcon role={card.role} />
            <Txt size="small" tone="subtle" style={{ flexShrink: 1 }}>
              {[card.label, card.role && roleName(t, card.role), rank.note].filter(Boolean).join(' · ')}
            </Txt>
          </View>
        </View>
        <Txt size="small" bold>
          {rank.name}
        </Txt>
        <RankPicture game={game === 'dota2' ? 'dota' : game} ranks={card} size={40} />
      </Pressable>
      {winRate !== null && (
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
            <Txt size="title">{format.percent(winRate)}</Txt>
            <Txt size="small" tone="subtle" style={{ flex: 1 }}>
              {`${
                card.wins === null
                  ? t.count('Stat_Games', card.games)
                  : t('Stat_WonLost', card.wins, card.games - card.wins)
              }${card.allTime ? ` (${t('Stat_AllTime')})` : ''}`}
            </Txt>
            <View style={{ alignItems: 'flex-end', gap: 4 }}>
              <Form value={card.form} />
              {Math.abs(card.streak) > 1 && (
                <Txt size="caption" tone={card.streak > 0 ? 'mint' : 'subtle'}>
                  {t(card.streak > 0 ? 'Stat_WinStreak' : 'Stat_LossStreak', Math.abs(card.streak))}
                </Txt>
              )}
            </View>
          </View>
          <Bar value={winRate / 100} good />
        </View>
      )}
      {card.numbers.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 14 }}>
          {card.numbers.map((item) => (
            <View key={item.kind}>
              <Txt size="caption" tone="subtle">
                {t(numberNames[item.kind])}
              </Txt>
              <Txt bold>{numberText(format, item.kind, item.value)}</Txt>
            </View>
          ))}
        </View>
      )}
      {card.before && (
        <SeasonChanges
          before={card.before}
          now={{ winRate: card.winRate, killDeath: numberOf('killDeath'), damagePerRound: numberOf('damagePerRound') }}
        />
      )}
      {card.top.length > 0 && (
        <View style={{ gap: 8 }}>
          <Txt size="small" bold tone="muted">
            {t(game === 'cs2' ? 'Stat_BestMaps' : game === 'lol' ? 'Stat_TopChampions' : 'Stat_TopHeroes')}
          </Txt>
          {card.top.map((pick) => (
            <View key={pick.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
              <Pick url={pick.imageUrl} name={pick.name} />
              <Txt size="small" lines={1} style={{ flex: 1 }}>
                {pick.name}
              </Txt>
              <Txt size="small" tone="subtle">
                {t.count('Stat_Games', pick.games)}
              </Txt>
              {pick.winRate !== null && (
                <Txt size="small" bold>
                  {format.percent(pick.winRate)}
                </Txt>
              )}
            </View>
          ))}
        </View>
      )}
      <Facts
        facts={[
          [
            t('Stat_WithGroup'),
            card.withGroupGames > 0 &&
              `${t('Stat_WonOf', card.withGroupWins, card.withGroupGames)}, ${format.percent(rate(card.withGroupWins, card.withGroupGames))}`,
          ],
          [
            t('Stat_BestWith'),
            card.bestWith.map((pair) => `${partner(pair)} ${format.percent(rate(pair.wins, pair.games))}`).join(', '),
          ],
        ]}
      />
      {extra.length > 0 && (
        <Txt size="small" tone="subtle">
          {extra.join(' · ')}
        </Txt>
      )}
      {card.links.length > 0 && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 20 }}>
          {card.links.map((link) => (
            <Pressable
              key={link.name}
              accessibilityRole="link"
              onPress={() => visit(link.url)}
              style={{ paddingVertical: 8 }}
            >
              <Txt size="small" tone="muted" style={{ textDecorationLine: 'underline' }}>
                {link.name}
              </Txt>
            </Pressable>
          ))}
        </View>
      )}
    </Card>
  );
}

/** Everyone's numbers as cards, or one number compared. */
export function Players({
  page: { game, cards, season },
}: {
  page: Pick<GroupStatsPage, 'game' | 'cards' | 'season'>;
}) {
  const t = useText();
  const { person } = useServer();
  const [view, setView] = useState<'cards' | 'table'>('cards');
  const ready = cards.filter((card) => card.state === 'ready');
  // Someone's second account isn't worth a line when their other one has a card.
  const missing = new Map<GroupStatsCard['state'], Set<string>>();
  for (const card of cards)
    if (card.state !== 'ready' && !ready.some((shown) => shown.userId === card.userId))
      missing.set(card.state, (missing.get(card.state) ?? new Set()).add(person(card.userId).name));
  return (
    <>
      <Txt size="heading">{t('Stat_Players')}</Txt>
      {ready.length === 0 ? (
        <Empty
          title={t(season?.chosen ? 'Season_None' : 'Stat_NobodyTitle')}
          body={t(season?.chosen ? 'Season_NoneBody' : 'Stat_NobodyBody')}
        />
      ) : (
        <Segments
          value={view}
          onChange={setView}
          options={[
            { value: 'cards', label: t('Stat_Cards') },
            { value: 'table', label: t('Stat_Table') },
          ]}
        />
      )}
      {ready.length > 0 && view === 'table' ? (
        <Compared game={game} cards={ready} />
      ) : (
        ready.map((card) => <PlayerCard key={`${card.userId}-${card.label}`} game={game} card={card} />)
      )}
      {[...missing].map(([state, names]) => (
        <Txt key={state} size="small" tone="subtle">
          {state === 'notShared'
            ? t('Stat_DontShare', [...names].join(', '))
            : `${t(states[state as keyof typeof states])}: ${[...names].join(', ')}`}
        </Txt>
      ))}
    </>
  );
}

/** A table is too wide for a phone, so it shows one of its columns, the best first. */
function Compared({ game, cards }: { game: StatsGame; cards: GroupStatsCard[] }) {
  const t = useText();
  const { person, format } = useServer();
  const [by, setBy] = useState('rank');
  const numbers = [...new Set(cards.flatMap((card) => card.numbers.map((item) => item.kind)))];
  const numberOf = (card: GroupStatsCard, kind: StatNumber) =>
    card.numbers.find((item) => item.kind === kind)?.value ?? null;
  const columns: Record<string, { label: string; of: (card: GroupStatsCard) => [order: number, text: string] }> = {
    rank: {
      label: t('Stat_Rank'),
      of: (card) => {
        const { order, name } = rankOf(t, format, game, card);
        return [order, name || '–'];
      },
    },
    games: { label: t('Stat_GamesColumn'), of: (card) => [card.games, format.number(card.games)] },
    winRate: {
      label: t('Stat_WinRate'),
      of: (card) => [card.winRate ?? 0, card.winRate === null ? '–' : format.percent(card.winRate)],
    },
    ...Object.fromEntries(
      numbers.map((kind) => [
        kind,
        {
          label: t(numberNames[kind]),
          of: (card: GroupStatsCard): [number, string] => {
            const own = numberOf(card, kind);
            return [own ?? -1, own === null ? '–' : numberText(format, kind, own)];
          },
        },
      ]),
    ),
    group: {
      label: t('Stat_WithGroup'),
      of: (card) => [
        rate(card.withGroupWins, card.withGroupGames),
        card.withGroupGames === 0 ? '–' : t('Stat_WonOf', card.withGroupWins, card.withGroupGames),
      ],
    },
  };
  const of = columns[by]?.of ?? (() => [0, ''] as [number, string]);
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Mg_Sort')}
          value={by}
          onChange={setBy}
          options={Object.entries(columns).map(([value, { label }]) => ({ value, label }))}
        />
      </View>
      {cards
        .map((card) => ({ card, value: of(card) }))
        .toSorted((a, b) => b.value[0] - a.value[0])
        .map(({ card, value: [, text] }, index) => (
          <View
            key={`${card.userId}-${card.label}`}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}
          >
            <Txt size="small" tone="subtle" style={{ width: 22 }}>
              {index + 1}
            </Txt>
            <View style={{ flex: 1 }}>
              <Txt lines={1}>{person(card.userId).name}</Txt>
              {card.label && (
                <Txt size="caption" tone="subtle">
                  {card.label}
                </Txt>
              )}
            </View>
            <Txt bold tone={index === 0 && cards.length > 1 ? 'mint' : 'text'}>
              {text}
            </Txt>
          </View>
        ))}
    </Card>
  );
}

/** Totals of the matches members played together. */
export function Summary({ matches }: { matches: GroupStatsPage['matches'] }) {
  const t = useText();
  const { format } = useServer();
  if (matches.length === 0) return null;
  const { won, lost, streak, seconds, members } = together(matches);
  return (
    <Card>
      <Facts
        facts={[
          [t('Stat_Together'), `${format.number(matches.length)} · ${t('Stat_WonLost', won, lost)}`],
          [t('Stat_WinRate'), format.percent(rate(won, won + lost))],
          [t('Stat_BestStreak'), `${format.number(streak)} ${t('Stat_WinsInRow')}`],
          [t('Stat_AverageGame'), seconds > 0 && t('Minutes', Math.round(seconds / 60))],
          [t('Stat_Squad'), `${format.number(members, 1)} ${t('Stat_SquadHint')}`],
        ]}
      />
    </Card>
  );
}

/** Heroes, champions or maps, and who wins with whom. */
export function Lists({ matches }: { matches: GroupStatsPage['matches'] }) {
  const t = useText();
  const { person, format } = useServer();
  const { picks, pairs } = together(matches);
  const maps = matches.some((match) => match.map);
  const first = (id: string) => person(id).name.split(' ')[0] ?? '';
  const row = (key: string, name: string, note: string | null, url: string | null, games: number, value: number) => (
    <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 }}>
      <Pick url={url} />
      <View style={{ flex: 1 }}>
        <Txt size="small" bold>
          {name}
        </Txt>
        {note && (
          <Txt size="caption" tone="subtle">
            {note}
          </Txt>
        )}
      </View>
      <Txt size="small" tone="subtle">
        {t.count('Stat_Games', games)}
      </Txt>
      <Txt size="small" bold>
        {format.percent(value)}
      </Txt>
    </View>
  );
  return (
    <>
      {picks.length > 0 && (
        <Section title={t(maps ? 'Stat_Maps' : 'Stat_Picks')}>
          {picks
            .slice(0, 8)
            .map((pick) =>
              row(
                pick.name,
                pick.name,
                pick.mostBy ? t('Stat_MostBy', first(pick.mostBy)) : null,
                pick.imageUrl,
                pick.games,
                pick.winRate ?? 0,
              ),
            )}
        </Section>
      )}
      {pairs.length > 0 && (
        <Section title={t('Stat_Pairs')}>
          {pairs
            .slice(0, 8)
            .map((pair) =>
              row(
                `${pair.first}-${pair.second}`,
                `${first(pair.first)}, ${first(pair.second)}`,
                null,
                null,
                pair.games,
                rate(pair.wins, pair.games),
              ),
            )}
        </Section>
      )}
    </>
  );
}
