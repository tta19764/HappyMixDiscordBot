import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import type { LeaderboardGame, LeaderboardKind, LeaderboardRank, LeaderboardView } from '@/api/generated';
import { addDays } from '@/lib/dates';
import { noon } from '../../src/format';
import { scoreText, titleOf } from '../../src/person';
import { useServer, useText } from '../../src/server';
import { BackButton, Bar, Loaded, PersonRow, Picture, Screen, Section, Segments, Txt } from '../../src/ui';

export default function Leaderboard() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.leaderboard);
  const [period, setPeriod] = useState<'week' | 'all'>('week');
  const [kind, setKind] = useState<LeaderboardKind>('voice');
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Lb_Title')}</Txt>
      <Segments
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week', label: t('Prof_Week') },
          { value: 'all', label: t('Act_Period_all') },
        ]}
      />
      <Loaded query={query}>
        {(view) => (
          <>
            <Segments
              value={kind}
              onChange={setKind}
              options={view.boards.map((board) => ({ value: board.kind, label: t(`Prof_Board_${board.kind}`) }))}
            />
            <Ranking view={view} kind={kind} week={period === 'week'} />
            <TopGames games={period === 'week' ? view.gamesWeek : view.gamesAllTime} />
            {view.winners.length > 0 && <Winners view={view} />}
          </>
        )}
      </Loaded>
    </Screen>
  );
}

function Ranking({ view, kind, week }: { view: LeaderboardView; kind: LeaderboardKind; week: boolean }) {
  const t = useText();
  const { format } = useServer();
  const board = view.boards.find((item) => item.kind === kind);
  if (!board) return null;
  const { top, mine } = week ? board.week : board.allTime;
  const best = Math.max(1, top[0]?.score ?? 1);
  const note =
    kind === 'dotaWinrate'
      ? t.count('Rank_DotaNote', week ? view.weekMatches : view.allTimeMatches)
      : kind === 'games'
        ? t('Rank_GamesNote')
        : kind === 'voice'
          ? t('Rank_VoiceNote')
          : '';
  return (
    <Section title={t(titleOf(kind, week))}>
      <Txt size="small" tone="subtle">
        {week
          ? t(
              'Rank_WeekHint',
              format.dayMonth(noon(view.weekStart)),
              format.dayMonth(noon(addDays(view.weekStart, 6))),
              format.minutes(view.titleHour * 60),
            )
          : t('Rank_AllHint')}
      </Txt>
      {top.length === 0 && <Txt tone="muted">{t('Rank_Empty')}</Txt>}
      {top.map((rank) => (
        <Rank key={rank.userId} kind={kind} rank={rank} best={best} />
      ))}
      {mine && mine.place > top.length && <Rank kind={kind} rank={mine} best={best} />}
      {!mine && top.length > 0 && (
        <Txt size="small" tone="subtle">
          {t('Rank_NotYou')}
        </Txt>
      )}
      {(note || view.regularsOnly) && (
        <Txt size="small" tone="subtle">
          {[note, view.regularsOnly && t('Rank_RegularsOnly')].filter(Boolean).join(' ')}
        </Txt>
      )}
    </Section>
  );
}

function Rank({ kind, rank, best }: { kind: LeaderboardKind; rank: LeaderboardRank; best: number }) {
  const t = useText();
  const { session, format } = useServer();
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        <Txt bold tone={rank.place === 1 ? 'warn' : 'subtle'} style={{ width: 28, textAlign: 'center' }}>
          {rank.place}
        </Txt>
        <View style={{ flex: 1 }}>
          <PersonRow
            id={rank.userId}
            note={[scoreText(t, format, kind, rank.score, rank.matches), rank.game].filter(Boolean).join(' · ')}
          />
        </View>
      </View>
      <Bar value={rank.score / best} good={rank.userId === session.userId} />
    </View>
  );
}

function TopGames({ games }: { games: LeaderboardGame[] }) {
  const t = useText();
  const { format } = useServer();
  const most = Math.max(1, games[0]?.seconds ?? 1);
  return (
    <Section title={t('Rank_TopGames')}>
      {games.length === 0 && <Txt tone="muted">{t('Rank_Empty')}</Txt>}
      {games.map((game) => (
        <View key={game.name} style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
          <Picture id={game.name} name={game.name} url={game.imageUrl} size={40} square />
          <View style={{ flex: 1, gap: 4 }}>
            <Txt bold lines={1}>
              {game.name}
            </Txt>
            <Bar value={game.seconds / most} />
            <Txt size="caption" tone="subtle">
              {`${format.seconds(game.seconds)} · ${t.count('Rank_Players', game.players)}`}
            </Txt>
          </View>
        </View>
      ))}
    </Section>
  );
}

/** Who got the titles in the last weeks. */
function Winners({ view }: { view: LeaderboardView }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Section title={t('Rank_Winners')}>
      {view.winners.map((week) => (
        <View key={week.start} style={{ gap: 6 }}>
          <Txt size="small" tone="subtle">
            {t('Rank_WeekOf', format.dayMonth(noon(week.start)), format.dayMonth(noon(addDays(week.start, 6))))}
          </Txt>
          {week.titles.map((title) => (
            <PersonRow
              key={title.kind}
              id={title.userId}
              note={`${t(titleOf(title.kind, true))} · ${scoreText(t, format, title.kind, title.value)}`}
            />
          ))}
        </View>
      ))}
    </Section>
  );
}
