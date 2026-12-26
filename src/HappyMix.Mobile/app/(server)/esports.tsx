import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { View } from 'react-native';
import {
  type EsportsSeries,
  type EsportsTeams,
  type EsportsWeekPage,
  placeBet,
  type SeriesTeam,
} from '@/api/generated';
import { byDay, record, share, wouldPay } from '@/esports/series';
import { useChange } from '../../src/changes';
import { Stages } from '../../src/esports/Stages';
import { noon } from '../../src/format';
import { brandIcon, gameIcon } from '../../src/logos';
import { Choice } from '../../src/pickers';
import { useServer, useText } from '../../src/server';
import {
  BackButton,
  Badge,
  Bar,
  Button,
  Card,
  Empty,
  Input,
  Loaded,
  Picture,
  Screen,
  Section,
  Segments,
  Sheet,
  Txt,
} from '../../src/ui';

type Game = 'cs2' | 'dota-2';
type Tab = 'week' | 'playoffs' | 'teams';

/** The followed teams of one game: this week, and each team's results. */
export default function Esports() {
  const t = useText();
  const { queries } = useServer();
  const { game: first, tab: asked } = useLocalSearchParams<{ game?: string; tab?: string }>();
  const [game, setGame] = useState<Game>(first === 'dota-2' ? first : 'cs2');
  const [tab, setTab] = useState<Tab>(asked === 'playoffs' || asked === 'teams' ? asked : 'week');
  const [team, setTeam] = useState<number>();
  const [betting, setBetting] = useState<EsportsSeries>();
  const week = useQuery({ ...queries.esportsWeek(game), enabled: tab === 'week' });
  const teams = useQuery({ ...queries.esportsTeams(game, team), enabled: tab === 'teams' });
  const playoffs = useQuery({ ...queries.esportsStages(game), enabled: tab === 'playoffs' });
  const shown = { week, teams, playoffs }[tab];
  return (
    <Screen onRefresh={shown.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Esports_Title')}</Txt>
      <Segments
        value={game}
        onChange={(next) => {
          setGame(next);
          setTeam(undefined);
        }}
        options={[
          { value: 'cs2', label: 'CS2', icon: gameIcon('cs2', { size: 18 }) },
          { value: 'dota-2', label: 'Dota 2', icon: gameIcon('dota-2', { size: 18 }) },
        ]}
      />
      <Segments
        value={tab}
        onChange={setTab}
        options={[
          { value: 'week', label: t('Es_Week') },
          { value: 'playoffs', label: t('Es_Playoffs') },
          { value: 'teams', label: t('Es_Teams') },
        ]}
      />
      {tab === 'week' ? (
        <Loaded query={week}>{(data) => <Week key={game} week={data} onBet={setBetting} />}</Loaded>
      ) : tab === 'playoffs' ? (
        <Loaded query={playoffs}>{(data) => <Stages key={game} page={data} onBet={setBetting} />}</Loaded>
      ) : (
        <Loaded query={teams}>{(data) => <Teams data={data} choose={setTeam} onBet={setBetting} />}</Loaded>
      )}
      {betting && (
        <BetSheet
          key={betting.id}
          game={game}
          series={betting}
          balance={shown.data?.balance ?? 0}
          close={() => setBetting(undefined)}
        />
      )}
    </Screen>
  );
}

function Failure({ reason }: { reason: string | null }) {
  const t = useText();
  return <Empty title={t('Es_Failed')} body={reason ? t('Es_FailedAdmin', reason) : t('Es_FailedBody')} />;
}

function Week({ week, onBet }: { week: EsportsWeekPage; onBet: (series: EsportsSeries) => void }) {
  const t = useText();
  const { format } = useServer();
  const [earlier, setEarlier] = useState(false);
  if (week.failed) return <Failure reason={week.reason} />;
  if (week.series.length === 0) return <Empty title={t('Es_WeekEmpty')} body={t('Es_WeekEmptyBody')} />;
  const live = week.series.filter(({ state }) => state === 'live');
  const rest = byDay(
    week.series.filter(({ state }) => state !== 'live'),
    format.dateOf,
  );
  const today = format.dateOf(new Date());
  const past = rest.filter(([day]) => day && day < today).reverse();
  const days = (list: typeof rest) =>
    list.map(([day, series]) => (
      <View key={day} style={{ gap: 10 }}>
        <Txt size="heading">{day ? format.day(noon(day)) : t('Es_NoTime')}</Txt>
        {series.map((item) => (
          <SeriesCard key={item.id} series={item} onBet={onBet} />
        ))}
      </View>
    ));
  return (
    <>
      {live.length > 0 && (
        <View style={{ gap: 10 }}>
          <Txt size="heading">{t('Es_Now')}</Txt>
          {live.map((item) => (
            <SeriesCard key={item.id} series={item} />
          ))}
        </View>
      )}
      {days(rest.filter(([day]) => !day || day >= today))}
      {past.length > 0 && !earlier && <Button onPress={() => setEarlier(true)}>{t('Es_Earlier')}</Button>}
      {earlier && days(past)}
    </>
  );
}

function Teams({
  data,
  choose,
  onBet,
}: {
  data: EsportsTeams;
  choose: (team: number) => void;
  onBet: (series: EsportsSeries) => void;
}) {
  const t = useText();
  const { server, format } = useServer();
  const { selected } = data;
  if (selected === null)
    return <Empty title={t('Es_NoTeams')} body={t(server.administrator ? 'Es_NoTeamsAdmin' : 'Es_NoTeamsBody')} />;
  const total = record(data.recent, selected);
  const figures: [string, number, number][] = [
    [t('Es_Series'), total.won, total.lost],
    [t('Es_Maps'), total.mapsWon, total.mapsLost],
  ];
  return (
    <>
      {data.followed.length > 1 && (
        <Segments
          value={String(selected)}
          onChange={(value) => choose(Number(value))}
          options={data.followed.map((item) => ({ value: String(item.id), label: item.name }))}
        />
      )}
      {data.failed ? (
        <Failure reason={data.reason} />
      ) : (
        <>
          {data.recent.length > 0 && (
            <Section title={data.followed.find(({ id }) => id === selected)?.name ?? ''}>
              <Txt size="small" tone="muted">
                {t('Es_LastOf', data.recent.length)}
              </Txt>
              {figures.map(([label, won, lost]) => (
                <View key={label} style={{ gap: 4 }}>
                  <Txt size="small">{`${label}: ${won}–${lost} · ${format.percent(share(won, lost))}`}</Txt>
                  <Bar value={share(won, lost) / 100} good />
                </View>
              ))}
            </Section>
          )}
          <Txt size="heading">{t('Es_Next')}</Txt>
          {data.upcoming.length === 0 && <Txt tone="muted">{t('Es_NoNext')}</Txt>}
          {data.upcoming.map((item) => (
            <SeriesCard key={item.id} series={item} showDay onBet={onBet} />
          ))}
          <Txt size="heading">{t('Es_Recent')}</Txt>
          {data.recent.length === 0 && <Txt tone="muted">{t('Es_NoRecent')}</Txt>}
          {data.recent.map((item) => (
            <SeriesCard key={item.id} series={item} showDay />
          ))}
        </>
      )}
    </>
  );
}

const Logo = ({ team }: { team: SeriesTeam }) => (
  <Picture id={String(team.id)} name={team.acronym || team.name} url={team.imageUrl} size={30} square />
);

/** One series: who plays, when or how it went, and bets. */
function SeriesCard({
  series,
  onBet,
  showDay,
}: {
  series: EsportsSeries;
  onBet?: (series: EsportsSeries) => void;
  showDay?: boolean;
}) {
  const t = useText();
  const { format } = useServer();
  const { state, start, teams, winnerId, bets } = series;
  const staked = bets?.teams.reduce((sum, item) => sum + item.staked, 0) ?? 0;
  const stream = state === 'finished' ? undefined : series.streams[0];
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        {series.leagueImageUrl && (
          <Picture id={series.league} name={series.league} url={series.leagueImageUrl} size={30} square />
        )}
        <View style={{ flex: 1 }}>
          <Txt size="small" bold>
            {[series.league, series.season].filter(Boolean).join(' ')}
          </Txt>
          <Txt size="small" tone="muted">
            {[series.stage ?? series.tournament, series.bestOf && t('Next_BestOf', series.bestOf)]
              .filter(Boolean)
              .join(', ')}
          </Txt>
        </View>
        {state === 'live' ? (
          <Badge tone="bad">{t('Happening_Live')}</Badge>
        ) : state === 'canceled' ? (
          <Badge>{t('Es_Canceled')}</Badge>
        ) : (
          <Txt size="small" bold={!!start} tone={start ? 'text' : 'muted'}>
            {start ? `${showDay ? `${format.shortDate(start)}, ` : ''}${format.time(start)}` : t('Es_NoTime')}
          </Txt>
        )}
      </View>
      {[teams[0], teams[1]].map((team, index) => {
        const stake = bets?.teams.find((item) => item.teamId === team?.id);
        const won = team !== undefined && winnerId === team.id;
        return (
          <View
            // biome-ignore lint/suspicious/noArrayIndexKey: a series always has two places.
            key={index}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 32 }}
          >
            {team && <Logo team={team} />}
            <View style={{ flex: 1 }}>
              <Txt bold={won} tone={!team || (winnerId !== null && !won) ? 'muted' : 'text'}>
                {team?.name ?? t('Es_Tbd')}
              </Txt>
              {stake && stake.mine > 0 && (
                <Txt size="caption" tone="warn">
                  {t('Es_Mine', t.count('Coins', stake.mine))}
                </Txt>
              )}
            </View>
            {stake && stake.pays !== null && <Txt size="small" tone="muted">{`×${format.number(stake.pays, 2)}`}</Txt>}
            {team?.score != null && (
              <Txt size="heading" tone={won ? 'mint' : 'text'}>
                {team.score}
              </Txt>
            )}
          </View>
        );
      })}
      {bets?.noCoefficient && (
        <Txt size="small" tone="subtle">
          {t('Es_NoCoefficient')}
        </Txt>
      )}
      {series.maps.length > 0 && (
        <Txt size="small" tone="muted">
          {series.maps
            .map((map) => {
              const winner = teams.find(({ id }) => id === map.winnerId);
              const result = map.rounds.length === 2 ? map.rounds.join(':') : (winner?.acronym ?? winner?.name);
              return `${map.name ?? t('Happening_Map', map.number)} ${map.live && !result ? t('Happening_Live') : (result ?? '—')}`;
            })
            .join(' · ')}
        </Txt>
      )}
      {staked > 0 && (
        <Txt size="small" tone="muted">
          {t('Es_Staked', t.count('Coins', staked))}
        </Txt>
      )}
      {(stream || (bets?.open && onBet)) && (
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {stream && (
            <Button
              icon={brandIcon(stream, { size: 18 }) ?? 'monitor'}
              style={{ flex: 1 }}
              onPress={() => void openBrowserAsync(stream)}
            >
              {t('Es_Watch')}
            </Button>
          )}
          {bets?.open && onBet && (
            <Button kind="primary" icon="coin" style={{ flex: 1 }} onPress={() => onBet(series)}>
              {t('Es_Bet')}
            </Button>
          )}
        </View>
      )}
    </Card>
  );
}

const steps = [10, 50, 100];

/** Betting on a series: the team, the coins and what they would bring. */
function BetSheet({
  game,
  series,
  balance,
  close,
}: {
  game: Game;
  series: EsportsSeries;
  balance: number;
  close: () => void;
}) {
  const t = useText();
  const { server, format } = useServer();
  const [team, setTeam] = useState<number>();
  const [text, setText] = useState('');
  const { bets, teams } = series;
  const amount = /^\d{1,7}$/.test(text) ? Number(text) : 0;
  const chosen = teams.find(({ id }) => id === team);
  const left = bets?.left ?? null;
  const most = left === null ? balance : Math.min(balance, left);
  const tooMuch = amount > most;
  const bet = useChange<{ seriesId: number; teamId: number; amount: number; pays: number | null }>({
    send: (body) => placeBet({ path: { guildId: server.id, game }, body, throwOnError: true }),
    done: (sent) => t('Es_Placed', t.count('Coins', sent.amount), chosen?.name ?? ''),
    after: close,
    parts: [['esports'], ['coins'], ['home'], ['navigation']],
  });
  return (
    <Sheet open close={close} title={teams.map(({ name }) => name).join(' – ')}>
      <Txt size="small" tone="muted">
        {t('Es_BetLead')}
      </Txt>
      {teams.map((item) => {
        const stake = bets?.teams.find(({ teamId }) => teamId === item.id);
        return (
          <Choice
            key={item.id}
            label={item.name}
            hint={stake?.staked ? t('Es_Staked', t.count('Coins', stake.staked)) : t('Es_Nobody')}
            selected={team === item.id}
            before={<Logo team={item} />}
            after={stake?.pays != null && <Txt bold>{`×${format.number(stake.pays, 2)}`}</Txt>}
            onPress={() => setTeam(item.id)}
          />
        );
      })}
      <Input
        label={t('Es_Amount')}
        hint={[t('Es_Have', t.count('Coins', balance)), left !== null && t('Es_Left', t.count('Coins', left))]
          .filter(Boolean)
          .join(' ')}
        value={text}
        onChangeText={(next) => setText(next.replace(/\D/g, ''))}
        inputMode="numeric"
        maxLength={7}
      />
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {steps.map((step) => (
          <Button
            key={step}
            style={{ flex: 1, paddingHorizontal: 4 }}
            disabled={step > most}
            onPress={() => setText(String(step))}
          >
            {String(step)}
          </Button>
        ))}
        <Button style={{ flex: 1, paddingHorizontal: 4 }} disabled={most === 0} onPress={() => setText(String(most))}>
          {t('Es_AllIn')}
        </Button>
      </View>
      {bets && chosen && amount > 0 && (
        <Txt>
          {t(
            left === null ? 'Es_WouldPay' : 'Es_PaysYou',
            chosen.name,
            t.count('Coins', wouldPay(bets, chosen.id, amount)),
          )}
        </Txt>
      )}
      <Txt size="small" tone="subtle">
        {t(left === null ? 'Es_PaysHelp' : 'Es_PaysFixed')}
      </Txt>
      <Button
        kind="primary"
        busy={bet.isPending}
        disabled={!chosen || amount === 0 || tooMuch}
        onPress={() =>
          chosen &&
          bet.mutate({
            seriesId: series.id,
            teamId: chosen.id,
            amount,
            // The coefficient that was shown, so that a changed one is refused.
            pays: left === null ? null : (bets?.teams.find(({ teamId }) => teamId === chosen.id)?.pays ?? null),
          })
        }
      >
        {chosen && amount > 0 ? t('Es_BetGo', t.count('Coins', amount), chosen.name) : t('Es_Bet')}
      </Button>
    </Sheet>
  );
}
