import { useState } from 'react';
import { type EsportsSeries, placeBet } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Choice, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { TeamLogo } from './parts';
import { wouldPay } from './series';

const steps = [10, 50, 100];

/** Betting on a series: the team, the coins and what they would bring. */
export function BetSheet({
  game,
  series,
  balance,
  close,
}: {
  game: string;
  series: EsportsSeries | undefined;
  balance: number;
  close: () => void;
}) {
  const t = useText();
  const { server, format } = useServer();
  const [team, setTeam] = useState<number>();
  const [text, setText] = useState('');
  const amount = /^\d{1,7}$/.test(text) ? Number(text) : 0;
  const bets = series?.bets;
  const chosen = series?.teams.find(({ id }) => id === team);
  const leave = () => {
    setTeam(undefined);
    setText('');
    close();
  };
  const left = bets?.left ?? null;
  const most = left === null ? balance : Math.min(balance, left);
  const pays = left === null ? null : (bets?.teams.find(({ teamId }) => teamId === team)?.pays ?? null);
  const bet = useChange<{ seriesId: number; teamId: number; amount: number; pays: number | null }>({
    refresh: [['esports'], ['coins'], ['home'], ['navigation']],
    send: (body) => placeBet({ path: { guildId: server.id, game }, body, throwOnError: true }),
    done: (sent) => t('Es_Placed', t.count('Coins', sent.amount), chosen?.name ?? ''),
    after: leave,
  });
  const tooMuch = amount > most;
  return (
    <Sheet
      open={series !== undefined}
      onOpenChange={(open) => !open && leave()}
      title={series?.teams.map(({ name }) => name).join(' – ') ?? ''}
      description={t('Es_BetLead')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          busy={bet.isPending}
          disabled={!chosen || amount === 0 || tooMuch}
          onClick={() => series && team && bet.mutate({ seriesId: series.id, teamId: team, amount, pays })}
        >
          {chosen && amount > 0 ? t('Es_BetGo', t.count('Coins', amount), chosen.name) : t('Es_Bet')}
        </Button>
      }
    >
      <fieldset className="space-y-2">
        <legend className="mb-1.5 text-small font-medium">{t('Es_Winner')}</legend>
        {series?.teams.map((item) => {
          const stake = bets?.teams.find(({ teamId }) => teamId === item.id);
          return (
            <Choice key={item.id} aria-pressed={team === item.id} onClick={() => setTeam(item.id)}>
              <TeamLogo team={item} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{item.name}</span>
                <span className="block text-small text-text-muted">
                  {stake?.staked ? t('Es_Staked', t.count('Coins', stake.staked)) : t('Es_Nobody')}
                </span>
              </span>
              {stake?.pays != null && (
                <b className="text-heading font-semibold tabular-nums">×{format.number(stake.pays, 2)}</b>
              )}
            </Choice>
          );
        })}
      </fieldset>
      <Field
        label={t('Es_Amount')}
        className="mt-5"
        hint={
          <span className={tooMuch ? 'text-danger' : undefined}>
            {t('Es_Have', t.count('Coins', balance))} {left !== null && t('Es_Left', t.count('Coins', left))}
          </span>
        }
      >
        <input
          inputMode="numeric"
          value={text}
          onChange={(event) => setText(event.target.value.replace(/\D/g, ''))}
          className={inputClass}
        />
      </Field>
      <div className="mt-2 grid grid-cols-4 gap-2">
        {steps.map((step) => (
          <Button key={step} disabled={step > most} onClick={() => setText(String(step))} className="px-1">
            {step}
          </Button>
        ))}
        <Button disabled={most === 0} onClick={() => setText(String(most))} className="px-1">
          {t('Es_AllIn')}
        </Button>
      </div>
      {bets && team !== undefined && amount > 0 && (
        <p className="mt-5 rounded-card border border-border bg-surface-2 p-3" aria-live="polite">
          {t(
            left === null ? 'Es_WouldPay' : 'Es_PaysYou',
            chosen?.name ?? '',
            t.count('Coins', wouldPay(bets, team, amount)),
          )}
        </p>
      )}
      <p className="mt-3 text-small text-text-muted">
        {t(left === null ? 'Es_PaysHelp' : 'Es_PaysFixed')}{' '}
        <AppLink href={`/app/servers/${server.id}/coins/bets`}>{t('Coin_Tab_bets')}</AppLink>
      </p>
    </Sheet>
  );
}
