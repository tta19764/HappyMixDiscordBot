import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import {
  type BotQueues,
  type InventoryStatus,
  type Job,
  type PriceReason,
  runJob,
  setJobInterval,
} from '@/api/generated';
import { gameNames } from '@/inventory/filter';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { Badge, Button, Facts, Input, Loaded, Txt } from '../ui';
import { amount } from './amount';
import { Fold, Line } from './parts';

export function Jobs() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.jobs)}>{(jobs) => jobs.map((job) => <JobRow key={job.name} job={job} />)}</Loaded>
  );
}

function JobRow({ job }: { job: Job }) {
  const t = useText();
  const { server, format } = useServer();
  const key = `Job_${job.name.replaceAll('-', '_')}`;
  const name = t(key as TextKey);
  const [minutes, setMinutes] = useState<string>();
  const shown = minutes ?? String(job.every);
  const valid = /^\d+$/.test(shown) && Number(shown) >= job.min && Number(shown) <= job.max;
  const path = { guildId: server.id, name: job.name };
  const parts = [['bot', 'jobs']];
  const send = (value: number | null) => setJobInterval({ path, body: { minutes: value }, throwOnError: true });
  const save = useChange<number | null>({
    send,
    done: () => t('Dev_IntervalSaved', name),
    undo: () => () => send(job.every),
    after: () => setMinutes(undefined),
    parts,
  });
  const run = useChange({
    send: () => runJob({ path, throwOnError: true }),
    done: () => t('Dev_Started', name),
    parts,
  });
  const long = (value: number) => amount(t, format, value);
  return (
    <Fold
      title={name}
      hint={[
        t('Dev_EveryTime', long(job.every)),
        job.next &&
          !job.running &&
          t('Dev_NextIn', format.daysAway(job.next) === 0 ? format.time(job.next) : format.moment(job.next)),
      ]
        .filter(Boolean)
        .join(' · ')}
      aside={
        <>
          {job.every !== job.usual && <Badge>{t('Cfg_Changed')}</Badge>}
          {job.running && <Badge tone="good">{t('Dev_RunningNow')}</Badge>}
        </>
      }
    >
      <Txt>{t(`${key}_Hint` as TextKey)}</Txt>
      <Facts
        facts={[
          [t('Dev_Last'), job.previous ? format.moment(job.previous) : t('Dev_NotYet')],
          [t('Dev_Next'), job.next && format.moment(job.next)],
        ]}
      />
      <Input
        label={`${t('Dev_Interval')} (${t('Cfg_Unit_minutes')})`}
        hint={t('Dev_IntervalRange', long(job.min), long(job.max), long(job.usual))}
        inputMode="numeric"
        value={shown}
        onChangeText={(value) => setMinutes(value.trim())}
      />
      {shown !== String(job.every) && (
        <Button kind="primary" busy={save.isPending} disabled={!valid} onPress={() => save.mutate(Number(shown))}>
          {t('Plan_Save')}
        </Button>
      )}
      {job.every !== job.usual && (
        <Button busy={save.isPending} onPress={() => save.mutate(null)}>
          {t('Dev_Usual')}
        </Button>
      )}
      <Button icon="play" busy={job.running || run.isPending} onPress={() => run.mutate()}>
        {t('Dev_Run')}
      </Button>
    </Fold>
  );
}

const reasons: Record<PriceReason, TextKey> = { alert: 'Dev_ForAlert', new: 'Dev_NewItem', old: 'Dev_OldPrice' };
const states: Record<InventoryStatus, TextKey> = { ok: 'Rec_Ok', private: 'Rec_Private', failed: 'Rec_Failed' };

export function Queues() {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.queues)}>{(queues) => <QueueList queues={queues} />}</Loaded>;
}

function QueueList({ queues }: { queues: BotQueues }) {
  const t = useText();
  const { format, person } = useServer();
  const { prices, inventories, bets, refreshMinutes } = queues;
  const pace = (count: number, perRun: number) =>
    count === 0
      ? t('Dev_QueueEmpty')
      : t(
          'Dev_QueuePace',
          perRun,
          amount(t, format, refreshMinutes),
          format.seconds(Math.ceil(count / perRun) * refreshMinutes * 60),
        );
  const checked = (at: string | null) => (at ? t('Rec_Tried', format.ago(at)) : t('Dev_NeverChecked'));
  return (
    <>
      <Fold title={t('Dev_Prices')} hint={pace(prices.count, prices.perRun)} aside={<Count value={prices.count} />}>
        <Txt>{t('Dev_PricesHint', format.number(queues.priced))}</Txt>
        <List total={prices.count} shown={prices.first.length}>
          {prices.first.map((item) => (
            <Line
              key={`${item.game}-${item.name}`}
              title={item.name}
              hint={`${gameNames[item.game]} · ${checked(item.checkedAt)}`}
            >
              <Badge tone={item.reason === 'alert' ? 'warn' : 'plain'}>{t(reasons[item.reason])}</Badge>
            </Line>
          ))}
        </List>
      </Fold>
      <Fold
        title={t('Dev_Inventories')}
        hint={pace(inventories.count, inventories.perRun)}
        aside={<Count value={inventories.count} />}
      >
        <Txt>{t('Dev_InventoriesHint')}</Txt>
        <List total={inventories.count} shown={inventories.first.length}>
          {inventories.first.map((item) => (
            <Line
              key={`${item.game}-${item.steamId}`}
              title={person(item.userId).name}
              hint={`${gameNames[item.game]} · ${item.steamId} · ${checked(item.checkedAt)}`}
            >
              {item.status && <Badge tone={item.status === 'ok' ? 'good' : 'warn'}>{t(states[item.status])}</Badge>}
            </Line>
          ))}
        </List>
      </Fold>
      <Fold
        title={t('Dev_BetsWaiting')}
        hint={bets.length === 0 ? t('Dev_BetsNone') : t('Dev_BetsHintShort')}
        aside={<Count value={bets.length} />}
      >
        <Txt>{t('Dev_BetsHint')}</Txt>
        <List total={bets.length} shown={bets.length}>
          {bets.map((series) => (
            <Line
              key={series.matchId}
              title={series.name}
              hint={[series.beginAt && format.moment(series.beginAt), t('Dev_BetsPeople', series.bets, series.people)]
                .filter(Boolean)
                .join(' · ')}
            >
              {series.beginAt && Date.parse(series.beginAt) < Date.now() && (
                <Badge tone="warn">{t('Dev_SeriesStarted')}</Badge>
              )}
              <Txt>{t('Rec_Coins', format.number(series.staked))}</Txt>
            </Line>
          ))}
        </List>
      </Fold>
    </>
  );
}

function Count({ value }: { value: number }) {
  const { format } = useServer();
  return <Txt size="heading">{format.number(value)}</Txt>;
}

function List({ total, shown, children }: { total: number; shown: number; children: ReactNode }) {
  const t = useText();
  if (total === 0) return null;
  return (
    <View style={{ gap: 8 }}>
      {children}
      {total > shown && (
        <Txt size="small" tone="subtle">
          {t('Dev_First', shown)}
        </Txt>
      )}
    </View>
  );
}

export function Limits() {
  const t = useText();
  const { queries, format } = useServer();
  const text = (value: number, minutes: boolean | undefined) =>
    minutes ? amount(t, format, value) : format.number(value);
  return (
    <Loaded query={useQuery(queries.limits)}>
      {(limits) =>
        limits.map((limit) => (
          <Fold
            key={limit.key}
            title={t(`Lim_${limit.key}` as TextKey)}
            aside={<Txt bold>{text(limit.value, limit.minutes)}</Txt>}
          >
            <Txt>
              {t(
                `Lim_${limit.key}_Hint` as TextKey,
                text(limit.value, limit.minutes),
                limit.also == null ? '' : text(limit.also, limit.alsoMinutes),
              )}
            </Txt>
          </Fold>
        ))
      }
    </Loaded>
  );
}
