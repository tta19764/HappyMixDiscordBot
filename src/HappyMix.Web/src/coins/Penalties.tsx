import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { Note } from '@/admin/parts';
import { givePenalty } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, Card } from '@/components/ui';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { PeoplePicker } from '@/plan/PeoplePicker';
import { Empty, Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { AppealBadge, refresh, useAppeal } from './parts';

/** Everyone's penalties, for administrators. */
export function Penalties() {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const [giving, setGiving] = useState(false);
  const { data: coins } = useQuery(queries.coins);
  const appeal = useAppeal(coins?.appealDays ?? 0);
  return (
    <Loaded query={useQuery(queries.penalties)} skeleton="h-80">
      {({ channelId, penalties }) => (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="max-w-prose">
              <p className="text-text-muted">{t('Coin_PenaltyLead')}</p>
              <p className="mt-1 text-small text-text-subtle">{t('Coin_PenaltyWhere')}</p>
            </div>
            <Button variant="primary" onClick={() => setGiving(true)}>
              <Icon name="plus" />
              {t('Coin_PenaltyGive')}
            </Button>
          </div>
          {channelId === null && (
            <Note>
              {t('Coin_PenaltyNoChannel')}{' '}
              <AppLink href={`/app/servers/${server.id}/settings#cfg-coins`} className="font-medium underline">
                {t('Coin_Settings')}
              </AppLink>
            </Note>
          )}
          {penalties.length === 0 ? (
            <Empty title={t('Coin_NoPenalties')} />
          ) : (
            <Card className="p-2 md:p-3">
              <ul className="divide-y divide-border">
                {penalties.map((line) => {
                  const { name, avatarUrl } = person(line.userId);
                  return (
                    <li key={line.id} className="flex min-h-15 flex-wrap items-center gap-3 px-2 py-2">
                      <PersonButton id={line.userId} className="shrink-0">
                        <Avatar id={line.userId} name={name} url={avatarUrl} className="size-9" />
                      </PersonButton>
                      <span className="min-w-0 flex-1">
                        <PersonName id={line.userId} className="font-medium" />
                        <span className="block text-small wrap-anywhere text-text-subtle">
                          {[line.note, line.by && t('Coin_By', person(line.by).name), format.ago(line.at)]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </span>
                      <AppealBadge state={line.appeal} />
                      {line.appeal === 'possible' && (
                        <Button onClick={() => appeal.ask(line)}>{t('Coin_Appeal')}</Button>
                      )}
                      <b className="min-w-14 text-right font-semibold tabular-nums">{format.signed(line.amount)}</b>
                    </li>
                  );
                })}
              </ul>
            </Card>
          )}
          {appeal.dialog}
          {giving && <PenaltySheet close={() => setGiving(false)} />}
        </div>
      )}
    </Loaded>
  );
}

function PenaltySheet({ close }: { close: () => void }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [who, setWho] = useState<string[]>([]);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [userId] = who;
  const coins = Number(amount);
  const ready =
    userId !== undefined && Number.isInteger(coins) && coins > 0 && coins <= 1_000_000 && reason.trim() !== '';
  const give = useChange<void>({
    refresh,
    send: async () => {
      const { data } = await givePenalty({
        path: { guildId: server.id },
        body: { userId: userId ?? '', amount: coins, reason: reason.trim() },
        throwOnError: true,
      });
      const { name } = person(userId ?? '');
      toast.success(t('Coin_PenaltyGiven', name, format.number(data.taken)), {
        description:
          [data.taken < coins && t('Coin_PenaltyCapped'), !data.posted && t('Coin_PenaltyNotPosted')]
            .filter(Boolean)
            .join(' ') || undefined,
      });
    },
    after: close,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (ready) give.mutate();
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t('Coin_PenaltyGive')}
      description={t('Coin_PenaltySheet')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="penalty"
            variant="primary"
            className="min-w-0 flex-1"
            busy={give.isPending}
            disabled={!ready}
          >
            <span className="truncate">
              {userId ? t('Coin_PenaltyTake', person(userId).name) : t('Coin_PenaltyPick')}
            </span>
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="penalty" onSubmit={submit} className="space-y-4">
        <Field label={t('Coin_PenaltyAmount')}>
          <input
            type="number"
            min={1}
            max={1_000_000}
            step={1}
            inputMode="numeric"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label={t('Coin_PenaltyReason')} hint={t('Coin_PenaltyReasonHint')}>
          <input
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={300}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <div>
          <p className="mb-1.5 text-small font-medium">{t('Coin_PenaltyMember')}</p>
          {/* Choosing another member takes the place of the first. */}
          <PeoplePicker value={who} onChange={(ids) => setWho(ids.slice(-1))} max={2} />
        </div>
      </form>
    </Sheet>
  );
}
