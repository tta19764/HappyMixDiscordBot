import { useState } from 'react';
import {
  findAramPlayers,
  findServerAram,
  type GroupMatch,
  type GroupMatchPlayer,
  type StatNumber,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { useGroupChange } from './parts';

const numberNames: Record<StatNumber, TextKey> = {
  kda: 'Stat_kda',
  killDeath: 'Stat_killDeath',
  damagePerRound: 'Stat_damagePerRound',
  headshots: 'Stat_headshots',
  mvps: 'Stat_mvps',
  goldPerMinute: 'Stat_goldPerMinute',
  xpPerMinute: 'Stat_xpPerMinute',
  netWorth: 'Stat_netWorth',
  lastHits: 'Stat_lastHits',
  denies: 'Stat_denies',
  heroDamage: 'Stat_heroDamage',
  creepsPerMinute: 'Stat_creepsPerMinute',
  creeps: 'Stat_creeps',
  gold: 'Stat_gold',
  damage: 'Stat_damage',
};

/** The name of a number and how it is written. */
export function useNumbers() {
  const t = useText();
  const { format } = useServer();
  return {
    name: (kind: StatNumber) => t(numberNames[kind]),
    value: (kind: StatNumber, value: number) => {
      if (kind === 'headshots') return format.percent(value);
      if (kind === 'kda' || kind === 'creepsPerMinute' || kind === 'damagePerRound') return format.number(value, 1);
      if (kind === 'killDeath') return format.number(value, 2);
      return value >= 10_000 ? `${format.number(value / 1000, 1)}k` : format.number(Math.round(value));
    },
  };
}

/** A hero's or a champion's picture, for next to its name. Champions are drawn square, heroes wide. */
export function Pick({ name, url, className }: { name: string; url: string | null; className?: string }) {
  const [broken, setBroken] = useState(false);
  if (!url) return null;
  const square = url.includes('/champion/');
  return (
    <span
      title={name}
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-[3px] bg-surface-2',
        square ? 'size-8' : 'h-6 w-10',
        className,
      )}
    >
      {broken ? (
        <span className="text-caption text-text-subtle">{name[0]}</span>
      ) : (
        <img src={url} alt="" loading="lazy" className="size-full object-cover" onError={() => setBroken(true)} />
      )}
    </span>
  );
}

const kinds: Record<string, TextKey> = {
  ranked: 'Stat_Ranked',
  normal: 'Stat_Normal',
  turbo: 'Stat_Turbo',
  aram: 'Stat_Aram',
  arena: 'Stat_Arena',
};

/** One game together, or one's own without a group; it opens to the scoreboard. */
export function MatchRow({
  groupId,
  everyone,
  match,
  league,
}: {
  groupId?: string;
  /** The match is in a list of the whole server: players go by name, not by what they played. */
  everyone?: boolean;
  match: GroupMatch;
  league?: boolean;
}) {
  const t = useText();
  const { person, format } = useServer();
  const ours = match.players.filter((player) => player.userId);
  const kind = match.kind && kinds[match.kind] ? t(kinds[match.kind] as TextKey) : null;
  const mode =
    league || !match.mode ? null : match.mode.replaceAll('_', ' ').replace(/^./, (first) => first.toUpperCase());
  const [title, ...rest] = [match.map, kind, mode].filter(Boolean);
  return (
    <details className="group border-t border-border first:border-t-0">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 transition-colors duration-120 hover:bg-hover">
        <span
          className={cn(
            'w-1 self-stretch rounded-full',
            match.won === null ? 'bg-border-strong' : match.won ? 'bg-mint-fill' : 'bg-c-coral',
          )}
        />
        <span className="min-w-0 flex-1 basis-28">
          <span className="block font-semibold">{title ?? t('Stat_Match')}</span>
          <span className="block text-small text-text-subtle">
            {[
              ...rest,
              `${format.day(match.startedAt)}, ${format.time(match.startedAt)}`,
              t('Minutes', Math.round(match.seconds / 60)),
            ].join(' · ')}
          </span>
        </span>
        <span className="flex max-w-full items-center gap-2 text-small max-md:order-last max-md:w-full max-md:pl-5">
          {ours.slice(0, 5).map((player) => (
            <span key={`${player.userId}-${player.pick}`} className="flex min-w-0 items-center gap-1.5">
              <Pick name={player.pick ?? ''} url={player.imageUrl} />
              <span className="truncate">
                {groupId || everyone
                  ? person(player.userId ?? '').name.split(' ')[0]
                  : [player.pick, `${player.kills}/${player.deaths}/${player.assists}`].filter(Boolean).join(' · ')}
              </span>
            </span>
          ))}
        </span>
        <span className="text-right">
          {match.ourScore !== null && (
            <b className="block font-mono font-semibold">
              {match.ourScore}:{match.theirScore}
            </b>
          )}
          <span className={cn('block text-small', match.won ? 'text-mint' : 'text-text-subtle')}>
            {t(match.won === null ? 'Stat_Against' : match.won ? 'Stat_Won' : 'Stat_Lost')}
          </span>
        </span>
        <Icon
          name="chevron"
          className="size-4 opacity-60 group-open:rotate-180 motion-safe:transition-transform motion-safe:duration-180"
        />
      </summary>
      <div className="space-y-4 bg-sunken px-4 py-4">
        <Side players={match.players.filter((player) => player.ours)} title={t('Stat_OurTeam')} />
        <Side players={match.players.filter((player) => !player.ours)} title={t('Stat_TheirTeam')} />
        {league && match.whole && (groupId || everyone) && <FindAram groupId={groupId} matchId={match.id} />}
      </div>
    </details>
  );
}

function Side({ players, title }: { players: GroupMatchPlayer[]; title: string }) {
  const t = useText();
  const { person } = useServer();
  const { name, value } = useNumbers();
  if (players.length === 0) return null;
  const columns = [...new Set(players.flatMap((player) => player.numbers.map((item) => item.kind)))];
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-small">
        <thead className="text-left text-text-subtle">
          <tr>
            <th className="w-1/2 pb-2 font-medium">{title}</th>
            <th className="px-3 pb-2 text-right font-medium whitespace-nowrap">{t('Stat_KillsDeaths')}</th>
            {columns.map((kind) => (
              <th key={kind} className="px-3 pb-2 text-right font-medium whitespace-nowrap">
                {name(kind)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {players.map((player, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: players without a name have nothing else.
            <tr key={index} className="border-t border-border">
              <td className="py-1.5 pr-3">
                <span className="flex items-center gap-2.5">
                  <Pick name={player.pick ?? ''} url={player.imageUrl} />
                  <span className="min-w-0">
                    <span className={cn('block whitespace-nowrap', player.userId && 'font-semibold')}>
                      {player.userId ? person(player.userId).name : (player.name ?? t('Stat_Hidden'))}
                    </span>
                    {player.pick && <span className="block text-caption text-text-subtle">{player.pick}</span>}
                  </span>
                  {player.aramGames > 0 && <Badge tone="info">{t('Stat_PlaysAram', player.aramGames)}</Badge>}
                </span>
              </td>
              <td className="px-3 text-right font-mono whitespace-nowrap">
                {player.kills}/{player.deaths}/{player.assists}
              </td>
              {columns.map((kind) => {
                const found = player.numbers.find((item) => item.kind === kind);
                return (
                  <td key={kind} className="px-3 text-right font-mono whitespace-nowrap">
                    {found ? value(kind, found.value) : '–'}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Riot answers slowly, so other players of the match are only checked when someone asks. */
function FindAram({ groupId, matchId }: { groupId?: string; matchId: string }) {
  const t = useText();
  const { server } = useServer();
  const [found, setFound] = useState<{ checked: number; aram: number; left: number }>();
  const find = useGroupChange({
    refresh: [groupId ? ['groups', groupId, 'stats'] : ['game-stats']],
    send: async () => {
      const { data } = groupId
        ? await findAramPlayers({ path: { guildId: server.id, groupId, matchId }, throwOnError: true })
        : await findServerAram({ path: { guildId: server.id, matchId }, throwOnError: true });
      setFound(data);
    },
  });
  return (
    <div className="flex flex-wrap items-center gap-3">
      <Button disabled={find.isPending || found?.left === 0} onClick={() => find.mutate()}>
        <Icon name="search" />
        {t(find.isPending ? 'Stat_AramSearching' : 'Stat_AramFind')}
      </Button>
      <p role="status" className="text-small text-text-subtle">
        {found ? t('Stat_AramFound', found.checked, found.aram, found.left) : t('Stat_AramHint')}
      </p>
    </div>
  );
}
