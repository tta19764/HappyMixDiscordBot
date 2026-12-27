import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Polyline } from 'react-native-svg';
import {
  type FaceitPage,
  type FaceitPlayer,
  type FaceitRoomPage,
  type FaceitRoomTeam,
  findFaceitRoom,
  postFaceitMaps,
  type TeamMap,
} from '@/api/generated';
import {
  duels,
  type EloOrder,
  inOrder,
  type MapMark,
  markOf,
  roomStatus,
  signed,
  sparkline,
  standing,
  withPlayer,
} from '@/features/faceit';
import { chosenSeason, type Season, seasonFacts } from '@/features/seasons';
import { ChannelSheet } from '../ChannelSheet';
import { useChange } from '../changes';
import { DayLine } from '../DayLine';
import { RankPicture } from '../games/Rank';
import { SeasonChanges, SeasonPicker } from '../games/Season';
import { MapBadge } from '../logos';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import {
  Badge,
  Button,
  Card,
  Empty,
  Icon,
  Input,
  Loaded,
  PersonRow,
  Picture,
  Rows,
  Section,
  Segments,
  Txt,
} from '../ui';
import { Fold, Warning } from './parts';

const views = { team: 'Fc_Team', elo: 'Yours_EloName', room: 'Fc_Room' } as const;
type FaceitView = keyof typeof views;

interface Chosen {
  season: Season | undefined;
  onSeason: (season: Season | undefined) => void;
}

/** FACEIT for the server: maps for a team, everyone's Elo by day, and the opponents of a match. */
export function FaceitTab(chosen: Chosen) {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.faceit(chosen.season))}>{(page) => <Open page={page} {...chosen} />}</Loaded>;
}

function Open({ page, season, onSeason }: { page: FaceitPage } & Chosen) {
  const t = useText();
  const { session } = useServer();
  const [view, setView] = useState<FaceitView>('team');
  const mine = page.players.some((player) => player.userId === session.userId);
  const [team, setTeam] = useState<string[]>(mine ? [session.userId] : []);
  return (
    <>
      {!page.enabled && <Warning>{t('Gf_Off')}</Warning>}
      <Segments
        value={view}
        onChange={setView}
        options={(Object.keys(views) as FaceitView[]).map((value) => ({ value, label: t(views[value]) }))}
      />
      {page.season && view !== 'room' && <SeasonPicker plain choice={page.season} asked={season} onChange={onSeason} />}
      {!mine && view !== 'room' && (
        <Card style={{ gap: 12 }}>
          <Txt tone="muted">{t('Fc_NotHere')}</Txt>
          <Button icon="stats" onPress={() => router.push({ pathname: '/my-games', params: { tab: 'stats' } })}>
            {t('Gf_MyStats')}
          </Button>
        </Card>
      )}
      {view === 'room' ? (
        <Room />
      ) : page.players.length === 0 ? (
        <Empty title={t('Gf_Nobody')} body={t('Gf_NobodyBody')} />
      ) : view === 'elo' ? (
        <Elo page={page} />
      ) : (
        <Team page={page} team={team} onChange={setTeam} />
      )}
    </>
  );
}

const Level = ({ level, size = 28 }: { level: number | null; size?: number }) => (
  <RankPicture
    game="cs2"
    ranks={{ dota: null, cs2: { level, elo: null, winRate: null, recent: null }, lol: null }}
    size={size}
  />
);

function Team({ page, team, onChange }: { page: FaceitPage; team: string[]; onChange: (team: string[]) => void }) {
  const t = useText();
  const colors = useColors();
  const { person, format, queries, server } = useServer();
  const season = chosenSeason(page.season);
  const maps = useQuery(queries.faceitMaps(team, season));
  const [posting, setPosting] = useState(false);
  return (
    <>
      <Section
        title={t('Fc_Who')}
        aside={
          <Txt size="small" tone="subtle">
            {t('Fc_WhoHint', page.teamSize)}
          </Txt>
        }
      >
        {page.players.map((player) => {
          const { name, avatarUrl } = person(player.userId);
          const chosen = team.includes(player.userId);
          const full = !chosen && team.length >= page.teamSize;
          return (
            <Pressable
              key={player.userId}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: chosen, disabled: full }}
              disabled={full}
              onPress={() => onChange(withPlayer(team, player.userId, page.teamSize))}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                gap: 12,
                minHeight: 52,
                paddingHorizontal: 12,
                paddingVertical: 6,
                borderRadius: 8,
                borderWidth: 2,
                borderColor: chosen ? colors.text : colors.border,
                opacity: full ? 0.5 : 1,
              }}
            >
              <Picture id={player.userId} name={name} url={avatarUrl} size={32} />
              <View style={{ flex: 1 }}>
                <Txt bold lines={1}>
                  {name}
                </Txt>
                <Txt size="caption" tone="subtle">
                  {standing(t, player, format.number, season !== 'all' && season !== page.season?.current)}
                </Txt>
              </View>
              <Level level={player.level} />
            </Pressable>
          );
        })}
      </Section>
      {team.length === 0 ? (
        <Empty title={t('Fc_NoneChosen')} body={t('Fc_NoneChosenBody')} />
      ) : (
        <Loaded query={maps}>
          {(found) => (
            <>
              {found.elo !== null && <Txt tone="muted">{t('Fc_TeamElo', format.number(found.elo))}</Txt>}
              <Rows>
                {found.maps.map((map, index) => (
                  <MapRow
                    key={map.id}
                    map={map}
                    mark={markOf(index, found.maps.length, found.marked)}
                    players={page.players}
                  />
                ))}
              </Rows>
              <Button icon="news" onPress={() => setPosting(true)}>
                {t('Cb_Post')}
              </Button>
            </>
          )}
        </Loaded>
      )}
      {posting && (
        <ChannelSheet
          title={t('Cb_Post')}
          lead={t('Fc_PostLead')}
          send={(channelId) =>
            postFaceitMaps({
              path: { guildId: server.id },
              body: { channelId, members: team, season: String(season) },
              throwOnError: true,
            })
          }
          close={() => setPosting(false)}
        />
      )}
      <Fold title={t('Fc_ExplainTitle')}>
        <Txt tone="muted">{t('Fc_Explain1')}</Txt>
        <Txt tone="muted">{season === 'all' ? t('Fc_Explain2') : t('Season_Explain', season)}</Txt>
      </Fold>
    </>
  );
}

const row = { paddingHorizontal: 16, paddingVertical: 12, gap: 8 } as const;
const line = { flexDirection: 'row', alignItems: 'center', gap: 10 } as const;

const Mark = ({ mark }: { mark: MapMark }) => {
  const t = useText();
  return mark ? (
    <View>
      <Badge tone={mark === 'pick' ? 'good' : 'warn'}>{t(mark === 'pick' ? 'Fc_Pick' : 'Fc_Ban')}</Badge>
    </View>
  ) : null;
};

function MapRow({ map, mark, players }: { map: TeamMap; mark: MapMark; players: FaceitPlayer[] }) {
  const t = useText();
  const { person, format } = useServer();
  return (
    <View style={row}>
      <View style={line}>
        <MapBadge name={map.name} />
        <Txt bold>{map.name}</Txt>
        <Mark mark={mark} />
        <View style={{ flex: 1, alignItems: 'flex-end' }}>
          <Txt bold tone={map.rating >= 50 ? 'mint' : 'text'}>
            ≈ {format.percent(map.rating)}
          </Txt>
          <Txt size="caption" tone="subtle">
            {t('Fc_Expected')}
          </Txt>
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 6 }}>
        {map.players.map((item) => {
          const player = players.find(({ faceitId }) => faceitId === item.faceitId);
          if (!player) return null;
          const { name, avatarUrl } = person(player.userId);
          return (
            <View key={item.faceitId} accessible style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <Picture id={player.userId} name={name} url={avatarUrl} size={24} />
              <Txt size="small" tone={item.winRate === null ? 'subtle' : 'text'}>
                {item.winRate === null
                  ? t('Fc_NoGames')
                  : `${format.percent(item.winRate)} · ${t.count('Stat_Games', item.games)}`}
              </Txt>
            </View>
          );
        })}
      </View>
    </View>
  );
}

function Elo({ page }: { page: FaceitPage }) {
  const t = useText();
  const [order, setOrder] = useState<EloOrder>('elo');
  const chosen = page.season?.chosen ?? null;
  const over = chosen !== null && chosen !== page.season?.current;
  return (
    <>
      {!over && (
        <Segments
          value={order}
          onChange={setOrder}
          options={[
            { value: 'elo', label: t('Yours_EloName') },
            { value: 'week', label: t('Fc_SortWeek') },
          ]}
        />
      )}
      <Rows>
        {inOrder(page.players, over ? 'elo' : order).map((player) => (
          <EloRow key={player.userId} player={player} season={chosen !== null} over={over} />
        ))}
      </Rows>
      <Txt size="small" tone="subtle">
        {chosen === null ? t('Fc_HistoryNote', page.historyDays) : t('Season_EloDays')}
      </Txt>
    </>
  );
}

function EloRow({
  player,
  season,
  over,
}: {
  player: FaceitPlayer;
  /** The numbers are of one season, */
  season: boolean;
  /** which has ended. */
  over: boolean;
}) {
  const t = useText();
  const colors = useColors();
  const { person, format } = useServer();
  const [open, setOpen] = useState(false);
  const { elo, level, levelTo, week, month, history } = player;
  const label = t('Fc_HistoryOf', person(player.userId).name);
  const change = (value: number | null, text: 'Fc_InWeek' | 'Fc_InMonth') =>
    value !== null && (
      <Txt size="small" tone={value > 0 ? 'mint' : 'muted'}>
        {t(text, signed(value, format.number))}
      </Txt>
    );
  return (
    <View style={row}>
      <PersonRow id={player.userId} note={player.nickname}>
        {elo === null && !over ? (
          <Txt size="small" tone="muted">
            {t('Fc_NoRank')}
          </Txt>
        ) : (
          <Txt size="heading">{elo === null ? '—' : format.number(elo)}</Txt>
        )}
        <Level level={level} size={34} />
      </PersonRow>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 2 }}>
        {change(week, 'Fc_InWeek')}
        {change(month, 'Fc_InMonth')}
        {elo !== null && levelTo !== null && level !== null && (
          <Txt size="small" tone="subtle">
            {t('Fc_ToNext', format.number(levelTo - elo), level + 1)}
          </Txt>
        )}
      </View>
      <Txt size="small" tone={player.matches === 0 ? 'subtle' : 'text'}>
        {player.matches === 0 && season ? t('Season_None') : seasonFacts(t, format, player).join(' · ')}
      </Txt>
      {player.before && <SeasonChanges now={player} before={player.before} />}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ ...line, minHeight: 44 }}
      >
        <View style={{ flex: 1, height: 24 }}>
          {history.length > 1 && !open && (
            <Svg width="100%" height="100%" viewBox="0 0 100 100" preserveAspectRatio="none">
              <Polyline
                points={sparkline(history.slice(-30).map((day) => day.elo))}
                fill="none"
                stroke={colors.mint}
                strokeWidth={1.5}
                strokeLinejoin="round"
                vectorEffect="non-scaling-stroke"
              />
            </Svg>
          )}
        </View>
        <Icon name={open ? 'up' : 'chevron'} size={16} color={colors.subtle} />
      </Pressable>
      {open &&
        (history.length > 1 ? (
          <DayLine
            days={history.map((day) => ({ day: day.day, value: day.elo }))}
            label={label}
            text={(value) => format.number(value)}
          />
        ) : (
          <Txt tone="muted">{t(over ? 'Season_NoElo' : 'Fc_HistoryEmpty')}</Txt>
        ))}
    </View>
  );
}

function Room() {
  const t = useText();
  const { server } = useServer();
  const [link, setLink] = useState('');
  const [room, setRoom] = useState<FaceitRoomPage>();
  const find = useChange<string>({
    parts: [],
    send: async (wanted) =>
      setRoom(
        (await findFaceitRoom({ path: { guildId: server.id }, body: { link: wanted }, throwOnError: true })).data,
      ),
  });
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Input
          label={t('Fc_Link')}
          hint={t('Fc_LinkHint')}
          value={link}
          onChangeText={setLink}
          maxLength={300}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
        />
        <Button
          kind="primary"
          icon="search"
          busy={find.isPending}
          disabled={!link.trim()}
          onPress={() => find.mutate(link.trim())}
        >
          {t('Fc_Check')}
        </Button>
        <Txt size="small" tone="subtle">
          {t('Season_Room')}
        </Txt>
      </Card>
      {room && <Match key={room.matchId} room={room} busy={find.isPending} again={() => find.mutate(room.matchId)} />}
    </>
  );
}

function Match({ room, busy, again }: { room: FaceitRoomPage; busy: boolean; again: () => void }) {
  const t = useText();
  const { format } = useServer();
  const [chosen, setChosen] = useState<number>();
  const ours = chosen ?? room.ours ?? 0;
  const [us, them] = [room.teams[ours], room.teams[1 - ours]] as [FaceitRoomTeam, FaceitRoomTeam];
  const { maps, marked } = duels(us.maps, them.maps);
  const unknown = room.teams.flatMap((team) => team.players).filter((player) => !player.known).length;
  const status = roomStatus(room.status);
  const where = [status && t(status), room.map && t('Fc_OnMap', room.map)].filter(Boolean).join(' · ');
  return (
    <>
      <Section title={t('Fc_Side')}>
        <Segments
          value={String(ours)}
          onChange={(side) => setChosen(Number(side))}
          options={room.teams.map((team, index) => ({ value: String(index), label: team.name || String(index + 1) }))}
        />
        {where !== '' && <Txt tone="muted">{where}</Txt>}
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          <Button busy={busy} onPress={again}>
            {t('Fc_CheckAgain')}
          </Button>
          <Button icon="external" onPress={() => visit(room.url)}>
            {t('Fc_Open')}
          </Button>
        </View>
      </Section>
      {unknown > 0 && <Warning>{t('Fc_Partly', unknown)}</Warning>}
      {maps.length > 0 && (
        <>
          <Txt size="heading">{t('Fc_VoteTitle')}</Txt>
          <Rows>
            {maps.map((map, index) => (
              <View key={map.id} style={{ ...row, gap: 4 }}>
                <View style={line}>
                  <MapBadge name={map.name} size={26} />
                  <Txt bold>{map.name}</Txt>
                  <Mark mark={markOf(index, maps.length, marked)} />
                </View>
                <View style={line}>
                  <Txt size="small" tone="muted" style={{ flex: 1 }}>
                    {`${t('Fc_Us', format.percent(map.ours))} · ${t('Fc_Them', format.percent(map.theirs))}`}
                  </Txt>
                  <Txt bold={map.edge > 0} tone={map.edge > 0 ? 'mint' : 'muted'}>
                    {map.edge === 0
                      ? t('Fc_Even')
                      : t(map.edge > 0 ? 'Fc_Better' : 'Fc_Worse', format.percent(Math.abs(map.edge)))}
                  </Txt>
                </View>
              </View>
            ))}
          </Rows>
        </>
      )}
      <Side title={t('Fc_Side')} team={us} />
      <Side title={t('Fc_Room')} team={them} />
      <Txt size="small" tone="subtle">
        {t('Fc_Explain2')}
      </Txt>
    </>
  );
}

function Side({ title, team }: { title: string; team: FaceitRoomTeam }) {
  const t = useText();
  const { format, person } = useServer();
  return (
    <>
      <View>
        <Txt size="heading">{title}</Txt>
        <Txt size="small" tone="muted">
          {[team.name, team.elo !== null && t('Fc_TeamElo', format.number(team.elo))].filter(Boolean).join(' · ')}
        </Txt>
      </View>
      <Rows>
        {team.players.map((player) => (
          <Pressable
            key={player.faceitId}
            accessibilityRole="link"
            onPress={() => visit(player.url)}
            style={{ ...line, paddingHorizontal: 16, paddingVertical: 10 }}
          >
            <Level level={player.level} />
            <View style={{ flex: 1 }}>
              <Txt lines={1}>{player.nickname}</Txt>
              {player.userId && (
                <Txt size="caption" tone="subtle" lines={1}>
                  {person(player.userId).name}
                </Txt>
              )}
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Txt size="small">
                {player.elo !== null ? t('Yours_Elo', format.number(player.elo)) : player.known ? t('Fc_NoRank') : '—'}
              </Txt>
              <Txt size="caption" tone="subtle">
                {player.known
                  ? [
                      player.winRate !== null && format.percent(player.winRate),
                      player.killDeath !== null && `K/D ${format.number(player.killDeath, 2)}`,
                      t.count('Stat_Games', player.matches),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  : t('Fc_NoNumbers')}
              </Txt>
            </View>
          </Pressable>
        ))}
      </Rows>
    </>
  );
}
