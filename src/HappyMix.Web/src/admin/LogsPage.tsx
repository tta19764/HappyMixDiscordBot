import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { LogLine, LogSeverity } from '@/api/generated';
import type { LogChoice } from '@/api/queries';
import { Icon } from '@/components/Icon';
import { Badge, Button, buttonClass, Skeleton, type Tone } from '@/components/ui';
import { Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Facts, Fold, Note, PageHead } from './parts';

const levels = ['information', 'warning', 'error', 'debug'] as const;
const areas = ['commands', 'discord', 'jobs', 'dashboard', 'integrations', 'system'];
const periods = ['hour', 'day', 'week', 'all'] as const;
const badges: Record<LogSeverity, [TextKey, Tone]> = {
  trace: ['Log_Routine', 'plain'],
  debug: ['Log_Routine', 'plain'],
  information: ['Log_Info', 'info'],
  warning: ['Log_Warning', 'warn'],
  error: ['Log_Error', 'live'],
  critical: ['Log_Error', 'live'],
};

/** What HappyMix did on the server. */
export function LogsPage() {
  const t = useText();
  const { server, queries } = useServer();
  const [choice, setChoice] = useState<LogChoice>({ level: 'information', period: 'day' });
  const [text, setText] = useState('');
  const [live, setLive] = useState(true);
  const search = useDebounced(text.trim());
  const asked: LogChoice = { ...choice, text: search || undefined };
  const { data, error, isPlaceholderData, isFetchingNextPage, fetchNextPage, hasNextPage, refetch } = useInfiniteQuery({
    ...queries.logs(asked),
    // Older pages are for reading back, so new entries wait then.
    refetchInterval: ({ state }) => (live && (state.data?.pages.length ?? 0) < 2 ? 10_000 : false),
  });
  const lines = data?.pages.flatMap((page) => page.lines);
  const set = (change: LogChoice) => setChoice((before) => ({ ...before, ...change }));
  const file = new URLSearchParams(
    Object.entries(asked).flatMap(([key, value]) => (value === undefined ? [] : [[key, String(value)]])),
  );
  return (
    <>
      <PageHead
        title={t('Logs_Title')}
        lead={t('Log_Lead')}
        aside={
          <a href={`/api/v1/servers/${server.id}/logs/file?${file}`} download className={buttonClass()}>
            <Icon name="external" />
            {t('Log_File')}
          </a>
        }
      />
      <div className="mb-4 space-y-3">
        <Segments
          label={t('Log_Level')}
          value={choice.level as (typeof levels)[number]}
          options={levels.map((value) => ({ value, label: t(`Log_Show_${value}`) }))}
          onChange={(level) => set({ level })}
        />
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Field label={t('Log_Area')}>
            <select
              value={choice.area ?? ''}
              onChange={(event) => set({ area: event.target.value || undefined })}
              className={inputClass}
            >
              <option value="">{t('Log_AllAreas')}</option>
              {areas.map((area) => (
                <option key={area} value={area}>
                  {t(`Log_Area_${area}` as TextKey)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Log_Period')}>
            <select
              value={choice.period}
              onChange={(event) => set({ period: event.target.value as LogChoice['period'] })}
              className={inputClass}
            >
              {periods.map((period) => (
                <option key={period} value={period}>
                  {t(`Log_Period_${period}`)}
                </option>
              ))}
            </select>
          </Field>
          <Field label={t('Log_Search')} className="sm:col-span-2">
            <input
              type="search"
              value={text}
              maxLength={100}
              onChange={(event) => setText(event.target.value)}
              placeholder={t('Log_SearchHint')}
              className={inputClass}
            />
          </Field>
        </div>
        <div className="grid gap-x-8 sm:grid-cols-2">
          <Toggle label={t('Log_Live')} hint={t('Log_LiveHint')} checked={live} onChange={setLive} />
          {data?.pages[0]?.canSeeBotWide && (
            <Toggle
              label={t('Log_BotWide')}
              hint={t('Log_BotWideHint')}
              checked={choice.botWide === true}
              onChange={(botWide) => set({ botWide })}
            />
          )}
        </div>
      </div>
      {!lines ? (
        error ? (
          <div className="space-y-3">
            <Note tone="warn">{error.message || t('Error_Block')}</Note>
            <Button onClick={() => void refetch()}>{t('Error_Retry')}</Button>
          </div>
        ) : (
          <div role="status" aria-label={t('Loading')}>
            <Skeleton className="h-96" />
          </div>
        )
      ) : lines.length === 0 ? (
        <Empty title={t('Log_None')} body={t('Log_NoneBody')} />
      ) : (
        <div className={cn('space-y-2 transition-opacity duration-120', isPlaceholderData && 'opacity-50')}>
          {lines.map((line) => (
            <Line key={line.id} line={line} />
          ))}
          {hasNextPage && (
            <Button onClick={() => void fetchNextPage()} disabled={isFetchingNextPage} className="w-full">
              {t('Log_Older')}
            </Button>
          )}
        </div>
      )}
    </>
  );
}

function Line({ line }: { line: LogLine }) {
  const t = useText();
  const { person, format } = useServer();
  const [label, tone] = badges[line.level];
  return (
    <Fold
      title={<span className="line-clamp-2 font-normal group-open:line-clamp-none">{line.message}</span>}
      hint={[
        format.moment(line.at),
        areas.includes(line.area) ? t(`Log_Area_${line.area}` as TextKey) : line.area,
        line.userId && person(line.userId).name,
      ]
        .filter(Boolean)
        .join(' · ')}
      aside={<Badge tone={tone}>{t(label)}</Badge>}
    >
      <Facts
        facts={[
          [t('Log_Source'), line.source],
          [t('Log_User'), line.userId && `${person(line.userId).name} (${line.userId})`],
          [t('Log_Scope'), line.botWide && t('Log_ScopeBot')],
        ]}
      />
      {line.details && <Code label={t('Log_Details')}>{pretty(line.details)}</Code>}
      {line.error && <Code label={t('Log_ErrorText')}>{line.error}</Code>}
    </Fold>
  );
}

const Code = ({ label, children }: { label: string; children: string }) => (
  <div>
    <p className="mb-1 text-small text-text-subtle">{label}</p>
    <pre className="max-h-80 overflow-auto rounded-control border border-border bg-sunken p-3 font-mono text-small whitespace-pre-wrap wrap-anywhere">
      {children}
    </pre>
  </div>
);

function pretty(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}
