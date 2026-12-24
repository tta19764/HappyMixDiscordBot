import { type ComponentRef, type ReactNode, useCallback, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { BracketPart, EsportsSeries, EsportsStagesPage, SeriesTeam, TournamentStage } from '@/api/generated';
import { clear } from '../color';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Card, Empty, Picture, Segments, Txt } from '../ui';

type Bet = (series: EsportsSeries) => void;

const Logo = ({ team, size = 24 }: { team: Pick<SeriesTeam, 'name' | 'acronym' | 'imageUrl'>; size?: number }) => (
  <Picture id={team.name} name={team.acronym || team.name} url={team.imageUrl} size={size} square />
);

/** Every tournament followed teams play in: its groups and its whole playoffs, with those teams highlighted. */
export function Stages({ page, onBet }: { page: EsportsStagesPage; onBet: Bet }) {
  const t = useText();
  const { server } = useServer();
  const [chosen, setChosen] = useState('0');
  if (page.failed)
    return <Empty title={t('Es_Failed')} body={page.reason ? t('Es_FailedAdmin', page.reason) : t('Es_FailedBody')} />;
  if (!page.follows)
    return <Empty title={t('Es_NoTeams')} body={t(server.administrator ? 'Es_NoTeamsAdmin' : 'Es_NoTeamsBody')} />;
  const tournament = page.tournaments[Number(chosen)] ?? page.tournaments[0];
  if (!tournament) return <Empty title={t('Es_NoStages')} body={t('Es_NoStagesBody')} />;
  const title = ({ name, season }: typeof tournament) => [name, season].filter(Boolean).join(' ');
  const playoffs = tournament.stages.filter((stage) => stage.playoffs);
  const groups = tournament.stages.filter((stage) => !stage.playoffs);
  // What is being played comes first.
  const stages = playoffs.some((stage) => stage.live) ? [...playoffs, ...groups] : [...groups, ...playoffs];
  return (
    <>
      {page.tournaments.length > 1 && (
        <Segments
          value={chosen}
          onChange={setChosen}
          options={page.tournaments.map((item, index) => ({ value: String(index), label: title(item) }))}
        />
      )}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <Logo team={{ name: tournament.name, acronym: null, imageUrl: tournament.imageUrl }} size={36} />
        <View style={{ flex: 1 }}>
          <Txt size="heading">{title(tournament)}</Txt>
          <Txt size="small" tone="muted">
            {t('Es_Highlighted')}
          </Txt>
        </View>
        {tournament.live && <Badge tone="bad">{t('Es_Running')}</Badge>}
      </View>
      {stages.map((stage) => (
        <Stage key={stage.id} stage={stage} teams={tournament.teams} onBet={onBet} />
      ))}
    </>
  );
}

function Stage({ stage, teams, onBet }: { stage: TournamentStage; teams: number[]; onBet: Bet }) {
  const t = useText();
  const { format } = useServer();
  const empty = stage.playoffs ? stage.bracket.length === 0 : stage.table.length === 0;
  return (
    <View style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        <Txt bold>{stage.name}</Txt>
        {stage.start && (
          <Txt size="small" tone="muted">
            {`${format.dayShortMonth(stage.start)}${stage.end ? ` – ${format.dayShortMonth(stage.end)}` : ''}`}
          </Txt>
        )}
        {stage.live && <Badge tone="bad">{t('Es_Running')}</Badge>}
      </View>
      {empty ? (
        <Card>
          <Txt tone="muted">
            {t(stage.failed ? 'Es_StageFailed' : stage.playoffs ? 'Es_BracketUnknown' : 'Es_GroupUnknown')}
          </Txt>
        </Card>
      ) : stage.playoffs ? (
        <Bracket parts={stage.bracket} teams={teams} onBet={onBet} />
      ) : (
        <Table stage={stage} teams={teams} />
      )}
    </View>
  );
}

function Table({ stage, teams }: { stage: TournamentStage; teams: number[] }) {
  const t = useText();
  const colors = useColors();
  const draws = stage.table.some((row) => row.draws > 0);
  const row = (key: string, ours: boolean, cells: [ReactNode, ReactNode, string, string], head?: boolean) => (
    <View
      key={key}
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 42,
        paddingRight: 12,
        paddingLeft: 9,
        borderLeftWidth: 3,
        borderLeftColor: ours ? colors.warn : 'transparent',
        backgroundColor: head ? colors.surface2 : ours ? clear(colors.warn, 0.15) : undefined,
      }}
    >
      <Txt size="small" tone="muted" style={{ width: 22 }}>
        {cells[0]}
      </Txt>
      <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>{cells[1]}</View>
      <Txt size="small" bold={ours} style={{ width: 62, textAlign: 'right' }}>
        {cells[2]}
      </Txt>
      <Txt size="small" tone="muted" style={{ width: 52, textAlign: 'right' }}>
        {cells[3]}
      </Txt>
    </View>
  );
  return (
    <Card style={{ padding: 0, overflow: 'hidden' }}>
      {row(
        'head',
        false,
        [
          '#',
          <Txt key="team" size="small" tone="muted">
            {t('Es_Team')}
          </Txt>,
          t('Es_Series'),
          t('Es_Maps'),
        ],
        true,
      )}
      {stage.table.map(({ team, rank, wins, draws: drawn, losses, mapsWon, mapsLost }) =>
        row(String(team.id), teams.includes(team.id), [
          rank,
          <View key="team" style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Logo team={team} />
            <Txt size="small" bold={teams.includes(team.id)} lines={1} style={{ flex: 1 }}>
              {team.name}
            </Txt>
          </View>,
          `${wins}–${draws ? `${drawn}–` : ''}${losses}`,
          `${mapsWon}–${mapsLost}`,
        ]),
      )}
    </Card>
  );
}

type Element = ComponentRef<typeof View>;
interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** A column for each round, and lines from each series to the one its winner plays next. */
function Bracket({ parts, teams, onBet }: { parts: BracketPart[]; teams: number[]; onBet: Bet }) {
  const t = useText();
  const colors = useColors();
  const board = useRef<Element>(null);
  const cards = useRef(new Map<number, Element>());
  const [boxes, setBoxes] = useState<Record<number, Box>>({});
  const measure = useCallback(() => {
    const area = board.current;
    if (!area) return;
    for (const [id, card] of cards.current)
      card.measureLayout(area, (x, y, width, height) => setBoxes((now) => ({ ...now, [id]: { x, y, width, height } })));
  }, []);
  const part = (kind: string) => parts.find((item) => item.kind === kind);
  const [upper, lower, final, third] = ['upper', 'lower', 'final', 'third'].map(part);
  const all = parts.flatMap(({ rounds }) => rounds.flatMap(({ series }) => series));
  const lines = all.flatMap(({ series, after }) =>
    after
      .filter(({ loser }) => !loser)
      .flatMap((link) => {
        const from = boxes[link.seriesId];
        const to = boxes[series.id];
        if (!from || !to || to.x < from.x + from.width) return [];
        const [x1, y1, y2] = [from.x + from.width, from.y + from.height / 2, to.y + to.height / 2];
        const winner = all.find((item) => item.series.id === link.seriesId)?.series.winnerId;
        const ours = winner != null && teams.includes(winner);
        return [{ path: `M${x1} ${y1}H${Math.round((x1 + to.x) / 2)}V${y2}H${to.x}`, ours }];
      }),
  );
  const columns = (section: BracketPart | undefined) =>
    section?.rounds.map((round) => (
      <View key={`${section.kind}-${round.number}-${round.title}`} style={{ width: 220 }}>
        <View style={{ padding: 6, marginBottom: 12, borderRadius: 8, backgroundColor: colors.surface2 }}>
          <Txt size="small" tone="muted" style={{ textAlign: 'center' }}>
            {section.kind === 'final'
              ? t('Es_Final')
              : section.kind === 'third'
                ? t('Es_Third')
                : (round.title ?? t('Es_Round', round.number))}
          </Txt>
        </View>
        <View style={{ flex: 1, justifyContent: 'space-around', gap: 16 }}>
          {round.series.map(({ series }) => (
            <View
              key={series.id}
              ref={(card) => {
                if (!card) return;
                cards.current.set(series.id, card);
                return () => void cards.current.delete(series.id);
              }}
            >
              <BracketCard series={series} teams={teams} onBet={onBet} />
            </View>
          ))}
        </View>
      </View>
    ));
  return (
    <ScrollView horizontal style={{ marginHorizontal: -16 }} contentContainerStyle={{ paddingHorizontal: 16 }}>
      <View ref={board} onLayout={measure} style={{ gap: 24, paddingBottom: 8 }}>
        <Svg style={{ position: 'absolute', left: 0, top: 0, right: 0, bottom: 0 }} width="100%" height="100%">
          {lines.map(({ path, ours }) => (
            <Path
              key={path}
              d={path}
              fill="none"
              stroke={ours ? colors.mint : colors.borderStrong}
              strokeWidth={ours ? 2 : 1.5}
            />
          ))}
        </Svg>
        {lower && <Txt bold>{t('Es_Upper')}</Txt>}
        <View style={{ flexDirection: 'row', gap: 36 }}>
          {columns(upper)}
          {columns(final)}
        </View>
        {lower && (
          <>
            <Txt bold>{t('Es_Lower')}</Txt>
            <View style={{ flexDirection: 'row', gap: 36 }}>{columns(lower)}</View>
          </>
        )}
        {third && <View style={{ flexDirection: 'row', gap: 36 }}>{columns(third)}</View>}
      </View>
    </ScrollView>
  );
}

function BracketCard({ series, teams, onBet }: { series: EsportsSeries; teams: number[]; onBet: Bet }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const live = series.state === 'live';
  const ours = series.teams.some(({ id }) => teams.includes(id));
  return (
    <Card style={{ padding: 0, borderColor: live ? colors.danger : ours ? colors.warn : colors.border }}>
      {[series.teams[0], series.teams[1]].map((team, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: a series always has two places.
          key={index}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 10,
            minHeight: 40,
            paddingHorizontal: 12,
            borderTopWidth: index,
            borderColor: colors.border,
            backgroundColor: team && teams.includes(team.id) ? clear(colors.warn, 0.15) : undefined,
          }}
        >
          {team && <Logo team={team} />}
          <Txt
            size="small"
            lines={1}
            bold={team && teams.includes(team.id)}
            tone={!team || (series.winnerId !== null && series.winnerId !== team.id) ? 'muted' : 'text'}
            style={{ flex: 1 }}
          >
            {team?.name ?? t('Es_Tbd')}
          </Txt>
          {team?.score != null && (
            <Txt size="small" bold tone={series.winnerId === team.id ? 'mint' : 'text'}>
              {team.score}
            </Txt>
          )}
        </View>
      ))}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          minHeight: 34,
          paddingHorizontal: 12,
          borderTopWidth: 1,
          borderColor: colors.border,
        }}
      >
        <Txt size="caption" tone={live ? 'danger' : 'subtle'} style={{ flex: 1 }}>
          {live ? t('Happening_Live') : series.start ? format.moment(series.start) : t('Es_NoTime')}
        </Txt>
        {series.bets?.open && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${series.teams.map(({ name }) => name).join(' – ')}: ${t('Es_Bet')}`}
            onPress={() => onBet(series)}
            hitSlop={8}
            style={{ paddingVertical: 8, paddingLeft: 12 }}
          >
            <Txt size="small" bold tone="mint">
              {t('Es_Bet')}
            </Txt>
          </Pressable>
        )}
      </View>
    </Card>
  );
}
