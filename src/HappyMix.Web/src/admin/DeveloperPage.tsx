import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import {
  type BotLimit,
  type BotQueues,
  type InventoryStatus,
  type Job,
  type PriceReason,
  runJob,
  saveBotSettings,
  setJobInterval,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { GameIcon } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { Badge, Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { Settings } from '@/settings/SettingsPage';
import { useServer } from '@/shell/ServerContext';
import { Facts, Fold, Note, PageHead, Tabs } from './parts';

const tabs: [string | undefined, TextKey, TextKey][] = [
  [undefined, 'Dev_Jobs', 'Dev_JobsHelp'],
  ['queues', 'Dev_Queues', 'Dev_QueuesHelp'],
  ['limits', 'Dev_Limits', 'Dev_LimitsHelp'],
  ['settings', 'Bot_Title', 'Bot_Lead'],
];

/** The whole bot, for its owners. */
export function DeveloperPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const { session } = useServer();
  const [key, , help] = tabs.find(([item]) => item === tab) ?? (tabs[0] as (typeof tabs)[number]);
  if (!session.botOwner)
    return (
      <>
        <PageHead title={t('Dev_Title')} />
        <Note>{t('Dev_OwnersOnly')}</Note>
      </>
    );
  return (
    <>
      <PageHead title={t('Dev_Title')} lead={t('Dev_Intro')} />
      <Tabs
        label={t('Dev_Title')}
        page="developer"
        open={key}
        items={tabs.map(([item, label]) => ({ key: item, label: t(label) }))}
      />
      <div key={key ?? 'jobs'} className="page-in">
        <p className="mb-4 max-w-prose text-text-muted">{t(help)}</p>
        {key === 'queues' ? (
          <Queues />
        ) : key === 'limits' ? (
          <Limits />
        ) : key === 'settings' ? (
          <BotSettings />
        ) : (
          <Jobs />
        )}
      </div>
    </>
  );
}

function Jobs() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.jobs)} skeleton="h-120">
      {(jobs) => (
        <div className="space-y-2">
          {jobs.map((job) => (
            <JobRow key={job.name} job={job} />
          ))}
        </div>
      )}
    </Loaded>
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
  const refresh = [['bot', 'jobs']];
  const send = (value: number | null) => setJobInterval({ path, body: { minutes: value }, throwOnError: true });
  const save = useChange<number | null>({
    send,
    done: () => t('Dev_IntervalSaved', name),
    undo: () => () => send(job.every),
    after: () => setMinutes(undefined),
    refresh,
  });
  const run = useChange({
    send: () => runJob({ path, throwOnError: true }),
    done: () => t('Dev_Started', name),
    refresh,
  });
  return (
    <Fold
      title={name}
      hint={
        <>
          {t('Dev_EveryTime', format.amount(job.every))}
          {job.next && !job.running && <> · {t('Dev_NextIn', format.ahead(job.next))}</>}
        </>
      }
      aside={
        <>
          {job.every !== job.usual && <Badge>{t('Cfg_Changed')}</Badge>}
          {job.running && <Badge tone="good">{t('Dev_RunningNow')}</Badge>}
        </>
      }
    >
      <p className="max-w-prose">{t(`${key}_Hint` as TextKey)}</p>
      <Facts
        facts={[
          [t('Dev_Last'), job.previous ? format.moment(job.previous) : t('Dev_NotYet')],
          [t('Dev_Next'), job.next && format.moment(job.next)],
        ]}
      />
      <form
        className="flex flex-wrap items-end gap-3 border-t border-border pt-3"
        onSubmit={(event) => {
          event.preventDefault();
          if (valid) save.mutate(Number(shown));
        }}
      >
        <Field
          label={t('Dev_Interval')}
          hint={t('Dev_IntervalRange', format.amount(job.min), format.amount(job.max), format.amount(job.usual))}
          className="min-w-48 flex-1"
        >
          <span className="flex items-center gap-2">
            <input
              inputMode="numeric"
              value={shown}
              aria-invalid={!valid}
              onChange={(event) => setMinutes(event.target.value.trim())}
              className={cn(inputClass, 'w-24 tabular-nums', !valid && 'border-danger')}
            />
            <span className="text-small text-text-subtle">{t('Cfg_Unit_minutes')}</span>
          </span>
        </Field>
        <span className="flex flex-wrap gap-2">
          {job.every !== job.usual && (
            <Button onClick={() => save.mutate(null)} disabled={save.isPending}>
              {t('Dev_Usual')}
            </Button>
          )}
          {shown !== String(job.every) && (
            <Button type="submit" variant="primary" disabled={!valid || save.isPending}>
              {t('Plan_Save')}
            </Button>
          )}
          <Button onClick={() => run.mutate()} disabled={job.running || run.isPending}>
            <Icon name="play" />
            {t('Dev_Run')}
            <span className="sr-only"> · {name}</span>
          </Button>
        </span>
      </form>
    </Fold>
  );
}

const reasons: Record<PriceReason, TextKey> = { alert: 'Dev_ForAlert', new: 'Dev_NewItem', old: 'Dev_OldPrice' };
const states: Record<InventoryStatus, TextKey> = { ok: 'Rec_Ok', private: 'Rec_Private', failed: 'Rec_Failed' };

function Queues() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.queues)} skeleton="h-56">
      {(queues) => <QueueList queues={queues} />}
    </Loaded>
  );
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
          format.amount(refreshMinutes),
          format.seconds(Math.ceil(count / perRun) * refreshMinutes * 60),
        );
  const checked = (at: string | null) => (at ? t('Rec_Tried', format.ago(at)) : t('Dev_NeverChecked'));
  return (
    <div className="space-y-2">
      <Fold title={t('Dev_Prices')} hint={pace(prices.count, prices.perRun)} aside={<Count value={prices.count} />}>
        <p className="max-w-prose">{t('Dev_PricesHint', format.number(queues.priced))}</p>
        <List total={prices.count} shown={prices.first.length}>
          {prices.first.map((item) => (
            <Row
              key={`${item.game}-${item.name}`}
              icon={<GameIcon game={item.game === 'cs2' ? 'cs2' : 'dota'} />}
              title={item.name}
              hint={checked(item.checkedAt)}
            >
              <Badge tone={item.reason === 'alert' ? 'warn' : 'plain'}>{t(reasons[item.reason])}</Badge>
            </Row>
          ))}
        </List>
      </Fold>
      <Fold
        title={t('Dev_Inventories')}
        hint={pace(inventories.count, inventories.perRun)}
        aside={<Count value={inventories.count} />}
      >
        <p className="max-w-prose">{t('Dev_InventoriesHint')}</p>
        <List total={inventories.count} shown={inventories.first.length}>
          {inventories.first.map((item) => (
            <Row
              key={`${item.game}-${item.steamId}`}
              icon={<GameIcon game={item.game === 'cs2' ? 'cs2' : 'dota'} />}
              title={person(item.userId).name}
              hint={`${item.steamId} · ${checked(item.checkedAt)}`}
            >
              {item.status && <Badge tone={item.status === 'ok' ? 'good' : 'warn'}>{t(states[item.status])}</Badge>}
            </Row>
          ))}
        </List>
      </Fold>
      <Fold
        title={t('Dev_BetsWaiting')}
        hint={bets.length === 0 ? t('Dev_BetsNone') : t('Dev_BetsHintShort')}
        aside={<Count value={bets.length} />}
      >
        <p className="max-w-prose">{t('Dev_BetsHint')}</p>
        <List total={bets.length} shown={bets.length}>
          {bets.map((series) => (
            <Row
              key={series.matchId}
              title={series.name}
              hint={[series.beginAt && format.moment(series.beginAt), t('Dev_BetsPeople', series.bets, series.people)]
                .filter(Boolean)
                .join(' · ')}
            >
              {series.beginAt && Date.parse(series.beginAt) < Date.now() && (
                <Badge tone="warn">{t('Dev_SeriesStarted')}</Badge>
              )}
              <span className="tabular-nums">{t('Rec_Coins', format.number(series.staked))}</span>
            </Row>
          ))}
        </List>
      </Fold>
    </div>
  );
}

function Count({ value }: { value: number }) {
  const { format } = useServer();
  return <span className="text-heading font-semibold tabular-nums">{format.number(value)}</span>;
}

function List({ total, shown, children }: { total: number; shown: number; children: ReactNode }) {
  const t = useText();
  if (total === 0) return null;
  return (
    <>
      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: a list that scrolls has to be reachable by keyboard. */}
      <ul tabIndex={0} className="max-h-96 divide-y divide-border overflow-y-auto border-t border-border">
        {children}
      </ul>
      {total > shown && <p className="text-small text-text-subtle">{t('Dev_First', shown)}</p>}
    </>
  );
}

const Row = ({
  icon,
  title,
  hint,
  children,
}: {
  icon?: ReactNode;
  title: string;
  hint: string;
  children?: ReactNode;
}) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
    {icon}
    <span className="min-w-0 flex-1 basis-48">
      <span className="block wrap-anywhere">{title}</span>
      <span className="block text-small text-text-subtle wrap-anywhere">{hint}</span>
    </span>
    {children}
  </li>
);

function Limits() {
  const t = useText();
  const { queries, format } = useServer();
  const text = (value: number, minutes: boolean | undefined) => (minutes ? format.amount(value) : format.number(value));
  return (
    <Loaded query={useQuery(queries.limits)} skeleton="h-120">
      {(limits: BotLimit[]) => (
        <div className="space-y-2">
          {limits.map((limit) => (
            <Fold
              key={limit.key}
              title={t(`Lim_${limit.key}` as TextKey)}
              aside={<span className="font-semibold tabular-nums">{text(limit.value, limit.minutes)}</span>}
            >
              <p className="max-w-prose">
                {t(
                  `Lim_${limit.key}_Hint` as TextKey,
                  text(limit.value, limit.minutes),
                  limit.also == null ? '' : text(limit.also, limit.alsoMinutes),
                )}
              </p>
            </Fold>
          ))}
        </div>
      )}
    </Loaded>
  );
}

function BotSettings() {
  const t = useText();
  const { server, queries } = useServer();
  return (
    <>
      <AppLink
        href={`/app/servers/${server.id}/settings`}
        className="mb-4 inline-block text-small text-text-muted underline underline-offset-3 hover:text-text"
      >
        {t('Bot_ServerLink')}
      </AppLink>
      <Loaded query={useQuery(queries.botSettings)}>
        {(page) => (
          <Settings
            page={{ ...page, roles: [], shop: [], soundpadBans: [], teams: [], defaultChannel: null }}
            send={(changes) => saveBotSettings({ path: { guildId: server.id }, body: { changes }, throwOnError: true })}
            refresh={[['bot'], ['settings'], ['plan']]}
          />
        )}
      </Loaded>
    </>
  );
}
