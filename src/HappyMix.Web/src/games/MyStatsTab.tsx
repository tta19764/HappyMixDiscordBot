import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  type MyStatsPages,
  readMyStatsAgain,
  type StatsGame,
  saveMyStatsSharing,
  showMyStatsAccount,
} from '@/api/generated';
import { RiotNotice } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { GameName } from '@/components/Logos';
import { Button, Card, IconButton, LinkButton } from '@/components/ui';
import { SeasonNotes, SeasonPicker } from '@/features/SeasonPicker';
import type { Season } from '@/features/seasons';
import { MatchRow } from '@/groups/MatchRow';
import { Block, Confirm, Toggle } from '@/groups/parts';
import { PlayerCard } from '@/groups/StatsTab';
import { gameNames, states } from '@/groups/statNames';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const refresh = [['my-games'], ['profiles'], ['cards'], ['home'], ['groups']];

export function MyStatsTab({ season }: { season: Season | undefined }) {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.myStats(season))} skeleton="h-120">
      {(stats) => (
        <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
          <Own stats={stats} season={season} />
          <Sharing stats={stats} season={season} />
        </div>
      )}
    </Loaded>
  );
}

function Own({ stats, season }: { stats: MyStatsPages; season: Season | undefined }) {
  const t = useText();
  const { server, format } = useServer();
  // The first game with numbers opens first; an address with a season is about Counter-Strike 2.
  const best = stats.games.find((page) => page.cards.some((card) => card.state === 'ready')) ?? stats.games[0];
  const [game, setGame] = useState<StatsGame | undefined>(season ? 'cs2' : undefined);
  const [shown, setShown] = useState(8);
  const page = stats.games.find((item) => item.game === game) ?? best;
  const again = useChange({
    refresh,
    send: () => readMyStatsAgain({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Stat_DoneRefresh',
  });
  if (!stats.shares || !page)
    return (
      <Card className="space-y-3 p-5">
        <h2 className="text-heading font-semibold">{t('Mg_ShareOffTitle')}</h2>
        <p className="max-w-prose text-text-muted">
          {t(stats.accounts.length === 0 ? 'Mg_NeedAccount' : 'Mg_ShareOffBody')}
        </p>
        {stats.accounts.length === 0 && (
          <LinkButton href={`/app/servers/${server.id}/my-games/accounts`}>
            <Icon name="links" />
            {t('Mg_ToAccounts')}
          </LinkButton>
        )}
      </Card>
    );
  const ready = page.cards.filter((card) => card.state === 'ready');
  const missing = page.cards.filter((card) => card.state !== 'ready');
  const updated = page.cards.find((card) => card.updatedAt)?.updatedAt;
  return (
    <div className="min-w-0 space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Segments
          label={t('Area_Games')}
          value={page.game}
          onChange={(next) => {
            setGame(next);
            setShown(8);
          }}
          options={stats.games.map((item) => ({
            value: item.game,
            label: <GameName game={item.game} name={gameNames[item.game]} />,
          }))}
        />
        <span className="ml-auto flex items-center gap-3 text-small text-text-subtle">
          {updated && t('Mg_Updated', format.ago(updated))}
          <IconButton label={t('Stat_Refresh')} disabled={again.isPending} onClick={() => again.mutate()}>
            <Icon name="refresh" className={cn(again.isPending && 'motion-safe:animate-spin')} />
          </IconButton>
        </span>
      </div>
      {page.season && (
        <div className="space-y-3">
          <SeasonPicker choice={page.season} asked={season} />
          <SeasonNotes choice={page.season} />
        </div>
      )}
      {ready.length > 0 && (
        <ul className="grid gap-4 md:grid-cols-[repeat(auto-fit,minmax(19rem,1fr))]">
          {ready.map((card) => (
            <li key={card.label} className="page-in flex min-w-0">
              <PlayerCard game={page.game} card={card} />
            </li>
          ))}
        </ul>
      )}
      {missing.length > 0 && (
        <Card className="space-y-1 px-4 py-3 text-text-muted">
          {missing.map((card) => (
            <p key={card.label}>
              {card.label && <b className="font-medium text-text">{card.label}: </b>}
              {card.state === 'notShared' ? t('Mg_NoCards') : t(states[card.state as keyof typeof states])}
            </p>
          ))}
        </Card>
      )}
      <Card className="overflow-hidden">
        <h2 className="p-4 text-heading font-semibold">{t('Mg_Matches')}</h2>
        {page.matches.length === 0 ? (
          <p className="px-4 pb-4 text-text-muted">{t(page.season?.chosen ? 'Season_None' : 'Mg_NoMatches')}</p>
        ) : (
          <div className="border-t border-border">
            {page.matches.slice(0, shown).map((match) => (
              <MatchRow key={match.id} match={match} league={page.game === 'lol'} />
            ))}
          </div>
        )}
        {page.matches.length > shown && (
          <div className="border-t border-border p-3">
            <Button className="w-full" onClick={() => setShown(page.matches.length)}>
              {t('Stat_Older')}
            </Button>
          </div>
        )}
      </Card>
      {page.game === 'lol' && <RiotNotice />}
    </div>
  );
}

function Sharing({ stats, season }: { stats: MyStatsPages; season: Season | undefined }) {
  const t = useText();
  const { server, queries } = useServer();
  const [asking, setAsking] = useState(false);
  const share = useChange<boolean>({
    refresh,
    send: (shares) => saveMyStatsSharing({ path: { guildId: server.id }, body: { shares }, throwOnError: true }),
    done: (shares) => t(shares ? 'Prof_StatsOn' : 'Prof_StatsOff'),
    show: (shares, set) => set(queries.myStats(season), (page) => ({ ...page, shares })),
  });
  const choose = useChange<{ id: string; shows: boolean }>({
    refresh,
    send: ({ id, shows }) =>
      showMyStatsAccount({ path: { guildId: server.id, accountId: id }, body: { shows }, throwOnError: true }),
    show: ({ id, shows }, set) =>
      set(queries.myStats(season), (page) => ({
        ...page,
        accounts: page.accounts.map((account) => (account.id === id ? { ...account, shown: shows } : account)),
      })),
  });
  const shownCount = stats.accounts.filter((account) => account.shown).length;
  return (
    <Block title={t('Mg_Sharing')}>
      <Toggle
        label={t('Prof_ShareStats')}
        hint={t('Prof_ShareStatsHint')}
        checked={stats.shares}
        disabled={share.isPending}
        onChange={(shares) => (shares ? share.mutate(true) : setAsking(true))}
      />
      {stats.shares && stats.accounts.length > 1 && (
        <div className="mt-2 border-t border-border pt-3">
          <h3 className="text-small font-medium text-text-muted">{t('Mg_ShareAccounts')}</h3>
          {stats.accounts.map((account) => (
            <Toggle
              key={account.id}
              label={account.name}
              hint={[
                account.onSteam ? 'Steam' : 'League of Legends',
                account.isMain && t('Rec_Main').toLocaleLowerCase(),
              ]
                .filter(Boolean)
                .join(' · ')}
              checked={account.shown}
              disabled={choose.isPending}
              // Without the last account nothing is shared, which also deletes what was saved.
              onChange={(shows) =>
                !shows && shownCount === 1 ? setAsking(true) : choose.mutate({ id: account.id, shows })
              }
            />
          ))}
        </div>
      )}
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Prof_StatsAsk')}
        action={t('Mem_StatsAction')}
        onConfirm={() => {
          setAsking(false);
          share.mutate(false);
        }}
      >
        <p>{t('Prof_StatsBody')}</p>
      </Confirm>
    </Block>
  );
}
