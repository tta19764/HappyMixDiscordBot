import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { givePenalty } from '@/api/generated';
import { AppealBadge, useAppeal } from './appeal';
import { useChange } from './changes';
import { PeoplePicker } from './pickers';
import { useServer, useText } from './server';
import { Button, Empty, Input, Loaded, PersonRow, Rows, Sheet, Txt } from './ui';

/** Everyone's penalties, for administrators. */
export function Penalties({ appealDays }: { appealDays: number }) {
  const t = useText();
  const { queries, person, format } = useServer();
  const [giving, setGiving] = useState(false);
  const appeal = useAppeal(appealDays);
  return (
    <Loaded query={useQuery(queries.penalties)}>
      {({ channelId, penalties }) => (
        <>
          <Txt tone="muted">{t('Coin_PenaltyLead')}</Txt>
          <Txt size="small" tone="subtle">
            {t('Coin_PenaltyWhere')}
          </Txt>
          <Button icon="plus" kind="primary" onPress={() => setGiving(true)}>
            {t('Coin_PenaltyGive')}
          </Button>
          {channelId === null && <Txt tone="warn">{t('Coin_PenaltyNoChannel')}</Txt>}
          {penalties.length === 0 ? (
            <Empty title={t('Coin_NoPenalties')} />
          ) : (
            <Rows>
              {penalties.map((line) => (
                <View key={line.id} style={{ padding: 14, gap: 10 }}>
                  <PersonRow
                    id={line.userId}
                    note={[line.note, line.by && t('Coin_By', person(line.by).name), format.ago(line.at)]
                      .filter(Boolean)
                      .join(' · ')}
                  >
                    <Txt bold>{format.signed(line.amount)}</Txt>
                  </PersonRow>
                  <AppealBadge state={line.appeal} />
                  {line.appeal === 'possible' && <Button onPress={() => appeal.ask(line)}>{t('Coin_Appeal')}</Button>}
                </View>
              ))}
            </Rows>
          )}
          {appeal.dialog}
          {giving && <Give close={() => setGiving(false)} />}
        </>
      )}
    </Loaded>
  );
}

function Give({ close }: { close: () => void }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [who, setWho] = useState<string[]>([]);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [userId = ''] = who;
  const coins = Number(amount);
  const ready = userId !== '' && Number.isInteger(coins) && coins > 0 && coins <= 1_000_000 && reason.trim() !== '';
  const give = useChange<void, { data: { taken: number; posted: boolean } }>({
    parts: [['coins'], ['home', 'yours'], ['navigation']],
    send: () =>
      givePenalty({
        path: { guildId: server.id },
        body: { userId, amount: coins, reason: reason.trim() },
        throwOnError: true,
      }),
    done: (_, { data }) =>
      [
        t('Coin_PenaltyGiven', person(userId).name, format.number(data.taken)),
        data.taken < coins && t('Coin_PenaltyCapped'),
        !data.posted && t('Coin_PenaltyNotPosted'),
      ]
        .filter(Boolean)
        .join(' '),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Coin_PenaltyGive')}>
      <Txt size="small" tone="muted">
        {t('Coin_PenaltySheet')}
      </Txt>
      <Input
        label={t('Coin_PenaltyAmount')}
        value={amount}
        onChangeText={setAmount}
        inputMode="numeric"
        maxLength={7}
      />
      <Input
        label={t('Coin_PenaltyReason')}
        hint={t('Coin_PenaltyReasonHint')}
        value={reason}
        onChangeText={setReason}
        maxLength={300}
      />
      <Txt size="small" bold>
        {t('Coin_PenaltyMember')}
      </Txt>
      {/* Choosing another member takes the place of the first. */}
      <PeoplePicker value={who} onChange={(ids) => setWho(ids.slice(-1))} max={2} />
      <Button kind="primary" busy={give.isPending} disabled={!ready} onPress={() => give.mutate()}>
        {userId ? t('Coin_PenaltyTake', person(userId).name) : t('Coin_PenaltyPick')}
      </Button>
    </Sheet>
  );
}
