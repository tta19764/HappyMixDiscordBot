import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { findAramPlayers, findServerAram, type GroupMatch, type GroupMatchPlayer } from '@/api/generated';
import { matchKinds, numberNames, numberText } from '@/groups/statNames';
import type { TextKey } from '@/lib/textKey';
import { useGroupChange } from '../changes';
import { MapBadge } from '../logos';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Icon, Rows, Txt } from '../ui';
import { Pick } from './Stats';

interface Where {
  groupId?: string;
  /** The matches are the whole server's: players go by name, not by what they played. */
  everyone?: boolean;
  league?: boolean;
}

/** Matches, newest first, some at once. */
export function Matches({ matches, ...where }: { matches: GroupMatch[] } & Where) {
  const t = useText();
  const [shown, setShown] = useState(8);
  return (
    <>
      <Rows>
        {matches.slice(0, shown).map((match) => (
          <MatchRow key={match.id} match={match} {...where} />
        ))}
      </Rows>
      {matches.length > shown && <Button onPress={() => setShown(shown + 20)}>{t('Stat_Older')}</Button>}
    </>
  );
}

/** One game; it opens to the scoreboard. */
export function MatchRow({ match, groupId, everyone, league }: { match: GroupMatch } & Where) {
  const t = useText();
  const colors = useColors();
  const { person, format } = useServer();
  const [open, setOpen] = useState(false);
  const kind = match.kind && matchKinds[match.kind] ? t(matchKinds[match.kind] as TextKey) : null;
  const mode =
    league || !match.mode ? null : match.mode.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase());
  const [title, ...rest] = [match.map, kind, mode].filter(Boolean);
  const ours = match.players.filter((player) => player.userId);
  return (
    <View>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', gap: 12, padding: 14 }}
      >
        <View
          style={{
            width: 4,
            borderRadius: 2,
            backgroundColor: match.won === null ? colors.borderStrong : match.won ? colors.mint : colors.danger,
          }}
        />
        <MapBadge name={match.map} />
        <View style={{ flex: 1, gap: 6 }}>
          <View>
            <Txt bold>{title ?? t('Stat_Match')}</Txt>
            <Txt size="small" tone="subtle">
              {[
                ...rest,
                format.daysAway(match.startedAt) < -300
                  ? format.date(match.startedAt)
                  : `${format.day(match.startedAt)}, ${format.time(match.startedAt)}`,
                match.seconds > 0 && t('Minutes', Math.round(match.seconds / 60)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
          </View>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
            {ours.slice(0, 5).map((player) => (
              <View
                key={`${player.userId}-${player.pick}`}
                style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}
              >
                <Pick url={player.imageUrl} />
                <Txt size="small">
                  {groupId || everyone
                    ? person(player.userId ?? '').name.split(' ')[0]
                    : [player.pick, `${player.kills}/${player.deaths}/${player.assists}`].filter(Boolean).join(' · ')}
                </Txt>
              </View>
            ))}
          </View>
        </View>
        <View style={{ alignItems: 'flex-end' }}>
          {match.ourScore !== null && <Txt bold>{`${match.ourScore}:${match.theirScore}`}</Txt>}
          <Txt size="small" tone={match.won ? 'mint' : 'subtle'}>
            {t(match.won === null ? 'Stat_Against' : match.won ? 'Stat_Won' : 'Stat_Lost')}
          </Txt>
          <Icon name={open ? 'up' : 'chevron'} size={16} color={colors.subtle} />
        </View>
      </Pressable>
      {open && (
        <View style={{ padding: 14, gap: 18, backgroundColor: colors.bg }}>
          <Side title={t('Stat_OurTeam')} players={match.players.filter((player) => player.ours)} />
          <Side title={t('Stat_TheirTeam')} players={match.players.filter((player) => !player.ours)} />
          {league && match.whole && (groupId || everyone) && <FindAram groupId={groupId} matchId={match.id} />}
        </View>
      )}
    </View>
  );
}

function Side({ title, players }: { title: string; players: GroupMatchPlayer[] }) {
  const t = useText();
  const { person, format } = useServer();
  if (players.length === 0) return null;
  return (
    <View style={{ gap: 10 }}>
      <Txt size="small" bold tone="muted">
        {title}
      </Txt>
      {players.map((player, index) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: players without a name have nothing else.
        <View key={index} style={{ gap: 4 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
            <Pick url={player.imageUrl} />
            <View style={{ flex: 1 }}>
              <Txt size="small" bold={!!player.userId} lines={1}>
                {player.userId ? person(player.userId).name : (player.name ?? t('Stat_Hidden'))}
              </Txt>
              {player.pick && (
                <Txt size="caption" tone="subtle">
                  {player.pick}
                </Txt>
              )}
            </View>
            {player.aramGames > 0 && <Badge tone="info">{t('Stat_PlaysAram', player.aramGames)}</Badge>}
            <Txt size="small" bold>{`${player.kills}/${player.deaths}/${player.assists}`}</Txt>
          </View>
          {player.numbers.length > 0 && (
            <Txt size="caption" tone="subtle">
              {player.numbers
                .map((item) => `${t(numberNames[item.kind])} ${numberText(format, item.kind, item.value)}`)
                .join(' · ')}
            </Txt>
          )}
        </View>
      ))}
    </View>
  );
}

/** Riot answers slowly, so other players of the match are only checked when someone asks. */
function FindAram({ groupId, matchId }: { groupId?: string; matchId: string }) {
  const t = useText();
  const { server } = useServer();
  const [found, setFound] = useState<{ checked: number; aram: number; left: number }>();
  const find = useGroupChange({
    parts: [groupId ? ['groups', groupId, 'stats'] : ['game-stats']],
    send: async () => {
      const { data } = groupId
        ? await findAramPlayers({ path: { guildId: server.id, groupId, matchId }, throwOnError: true })
        : await findServerAram({ path: { guildId: server.id, matchId }, throwOnError: true });
      setFound(data);
    },
  });
  return (
    <View style={{ gap: 8 }}>
      <Button icon="search" busy={find.isPending} disabled={found?.left === 0} onPress={() => find.mutate()}>
        {t(find.isPending ? 'Stat_AramSearching' : 'Stat_AramFind')}
      </Button>
      <Txt size="small" tone="subtle">
        {found ? t('Stat_AramFound', found.checked, found.aram, found.left) : t('Stat_AramHint')}
      </Txt>
    </View>
  );
}
