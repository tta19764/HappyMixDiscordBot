import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { countMyPlay, type MyPlay, type PlaySharing, saveMyPlay } from '@/api/generated';
import { BrandIcon } from '@/components/Logos';
import { Badge, Bar, Button, Card } from '@/components/ui';
import { Block, Confirm, Toggle } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { lowerFirst } from '@/people/CardView';
import { Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { GamePicture } from './GamePicture';

const refresh = [['my-games'], ['members'], ['leaderboard'], ['cards'], ['home'], ['groups']];

export function PlayTab() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.myPlay)} skeleton="h-120">
      {(play) => (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4">
            {play.now && <Now now={play.now} />}
            <Time play={play} />
          </div>
          <Sharing play={play} />
        </div>
      )}
    </Loaded>
  );
}

const Sources = ({ onSteam, onDiscord }: { onSteam: boolean; onDiscord: boolean }) => (
  <>
    {onSteam && (
      <Badge>
        <BrandIcon of="steam" className="mr-1.5 size-3.5 align-[-2px]" />
        Steam
      </Badge>
    )}
    {onDiscord && (
      <Badge>
        <BrandIcon of="discord" className="mr-1.5 size-3.5 align-[-2px]" />
        Discord
      </Badge>
    )}
  </>
);

function Now({ now }: { now: NonNullable<MyPlay['now']> }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Card className="page-in flex items-center gap-4 border-mint-fill p-4">
      <GamePicture url={now.imageUrl} className="w-28 rounded-control sm:w-40" />
      <div className="min-w-0">
        <p className="text-small font-medium text-mint">{t('Mg_NowPlaying')}</p>
        <p className="text-heading font-semibold wrap-anywhere">{now.name}</p>
        <p className="flex flex-wrap items-center gap-2 text-small text-text-subtle">
          {t('Mg_Since', format.duration(now.since))}
          <Sources {...now} />
        </p>
      </div>
    </Card>
  );
}

function Time({ play }: { play: MyPlay }) {
  const t = useText();
  const { server, format } = useServer();
  const [period, setPeriod] = useState<'week' | 'allTime'>(play.week.length > 0 ? 'week' : 'allTime');
  const [asking, setAsking] = useState<string>();
  const list = play[period];
  const longest = Math.max(1, ...list.map((game) => game.seconds));
  const stop = useChange<string>({
    refresh,
    send: (game) => countMyPlay({ path: { guildId: server.id }, body: { game, counts: false }, throwOnError: true }),
    done: (game) => t('Mg_DontCountDone', game),
    after: () => setAsking(undefined),
  });
  return (
    <Block
      title={t('Mg_PlayTime')}
      aside={
        <Segments
          label={t('Act_Period')}
          value={period}
          onChange={setPeriod}
          options={[
            { value: 'week', label: t('Mg_Week') },
            { value: 'allTime', label: t('Mg_AllTime') },
          ]}
        />
      }
    >
      {list.length === 0 ? (
        <div className="py-2">
          <p className="font-medium">{t('Mg_NoPlayTitle')}</p>
          <p className="text-text-muted">{t(play.sharing.shares ? 'Mg_NoPlayBody' : 'Mg_PlayOffBody')}</p>
        </div>
      ) : (
        <ul className="divide-y divide-border">
          {list.map((game) => (
            <li key={game.name} className="flex items-center gap-4 py-3">
              <GamePicture url={game.imageUrl} className="w-20 rounded-control sm:w-28" />
              <div className="min-w-0 flex-1">
                <p className="flex items-baseline gap-3">
                  <span className="min-w-0 flex-1 font-medium wrap-anywhere">{game.name}</span>
                  <b className="font-semibold whitespace-nowrap">{format.played(game.seconds / 60)}</b>
                </p>
                <div className="my-1.5">
                  <Bar value={game.seconds / longest} tone="good" />
                </div>
                <p className="flex flex-wrap items-center gap-2 text-small text-text-subtle">
                  <Sources {...game} />
                  {t('Mg_LastPlayed', lowerFirst(format.day(`${game.lastDay}T12:00:00Z`)))}
                  <Button className="ml-auto min-h-8 px-3 max-md:min-h-9" onClick={() => setAsking(game.name)}>
                    {t('Mg_DontCount')}
                  </Button>
                </p>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Confirm
        open={asking !== undefined}
        close={() => setAsking(undefined)}
        title={t('Mg_DontCountTitle', asking ?? '')}
        action={t('Mg_DontCountDo')}
        busy={stop.isPending}
        onConfirm={() => asking && stop.mutate(asking)}
      >
        <p>{t('Mg_DontCountBody')}</p>
      </Confirm>
    </Block>
  );
}

function Sharing({ play }: { play: MyPlay }) {
  const t = useText();
  const { server, queries } = useServer();
  const { sharing } = play;
  const save = useChange<PlaySharing>({
    refresh,
    send: (body) => saveMyPlay({ path: { guildId: server.id }, body, throwOnError: true }),
    show: (next, set) => set(queries.myPlay, (page) => ({ ...page, sharing: next })),
  });
  const again = useChange<string>({
    refresh,
    send: (game) => countMyPlay({ path: { guildId: server.id }, body: { game, counts: true }, throwOnError: true }),
    show: (game, set) =>
      set(queries.myPlay, (page) => ({ ...page, notCounted: page.notCounted.filter((name) => name !== game) })),
  });
  return (
    <div className="space-y-4">
      <Block title={t('Mg_WhatShows')}>
        <div className="divide-y divide-border">
          <Toggle
            label={t('Mg_ShowPlay')}
            hint={t('Mg_ShowPlayHint')}
            checked={sharing.shares}
            onChange={(shares) => save.mutate({ ...sharing, shares })}
          />
          <Toggle
            label={t('Mg_UseSteam')}
            hint={t(play.steamVerified ? 'Mg_UseSteamHint' : 'Mg_UseSteamNone')}
            checked={sharing.usesSteam}
            disabled={!sharing.shares}
            onChange={(usesSteam) => save.mutate({ ...sharing, usesSteam })}
          />
          <Toggle
            label={t('Mg_UseDiscord')}
            hint={t(play.readsStatuses ? 'Mg_UseDiscordHint' : 'Mg_UseDiscordOff')}
            checked={sharing.usesDiscord}
            disabled={!sharing.shares}
            onChange={(usesDiscord) => save.mutate({ ...sharing, usesDiscord })}
          />
        </div>
      </Block>
      {play.notCounted.length > 0 && (
        <Block title={t('Mg_NotCounted')}>
          <ul className="divide-y divide-border">
            {play.notCounted.map((game) => (
              <li key={game} className="flex min-h-12 items-center gap-3 py-1.5">
                <span className="min-w-0 flex-1 wrap-anywhere first-letter:uppercase">{game}</span>
                <Button className="min-h-8 px-3" onClick={() => again.mutate(game)}>
                  {t('Mg_CountAgain')}
                </Button>
              </li>
            ))}
          </ul>
        </Block>
      )}
    </div>
  );
}
