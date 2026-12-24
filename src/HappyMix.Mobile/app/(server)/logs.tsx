import { useInfiniteQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { LogLine, LogPeriod, LogSeverity } from '@/api/generated';
import { saveLogFile } from '../../src/admin/logFile';
import { Fold, Head, Note } from '../../src/admin/parts';
import { useChange } from '../../src/changes';
import { Select } from '../../src/pickers';
import type { LogChoice } from '../../src/queries';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Button,
  Empty,
  Facts,
  Input,
  Screen,
  Segments,
  Toggle,
  type Tone,
  Txt,
  useToast,
} from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

const levels = ['information', 'warning', 'error', 'debug'] as const;
const areas = ['commands', 'discord', 'jobs', 'dashboard', 'integrations', 'system'];
const periods: LogPeriod[] = ['hour', 'day', 'week', 'all'];
const badges: Record<LogSeverity, [TextKey, Tone]> = {
  trace: ['Log_Routine', 'plain'],
  debug: ['Log_Routine', 'plain'],
  information: ['Log_Info', 'info'],
  warning: ['Log_Warning', 'warn'],
  error: ['Log_Error', 'bad'],
  critical: ['Log_Error', 'bad'],
};

/** What HappyMix did on the server. */
export default function Logs() {
  const t = useText();
  const colors = useColors();
  const toast = useToast();
  const { server, queries } = useServer();
  const [choice, setChoice] = useState<LogChoice>({ level: 'information', period: 'day' });
  const [text, setText] = useState('');
  const [live, setLive] = useState(true);
  const search = useDebounced(text.trim());
  const asked: LogChoice = { ...choice, text: search || undefined };
  const query = useInfiniteQuery({
    ...queries.logs(asked),
    // Older pages are for reading back, so new entries wait then.
    refetchInterval: ({ state }) => (live && (state.data?.pages.length ?? 0) < 2 ? 10_000 : false),
  });
  const { data, error } = query;
  const lines = data?.pages.flatMap((page) => page.lines);
  const set = (change: LogChoice) => setChoice((before) => ({ ...before, ...change }));
  const file = useChange({
    parts: [],
    send: async () => {
      if (await saveLogFile(server.id, asked)) toast({ text: t('Plan_Saved') });
    },
  });
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Head title={t('Logs_Title')} lead={t('Log_Lead')} />
      <Button icon="logs" busy={file.isPending} onPress={() => file.mutate()}>
        {t('Log_File')}
      </Button>
      <Segments
        value={choice.level as (typeof levels)[number]}
        onChange={(level) => set({ level })}
        options={levels.map((value) => ({ value, label: t(`Log_Show_${value}`) }))}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Select
          label={t('Log_Area')}
          value={choice.area ?? ''}
          onChange={(area) => set({ area: area || undefined })}
          options={[
            { value: '', label: t('Log_AllAreas') },
            ...areas.map((area) => ({ value: area, label: t(`Log_Area_${area}` as TextKey) })),
          ]}
        />
        <Select
          label={t('Log_Period')}
          value={choice.period ?? 'day'}
          onChange={(period) => set({ period })}
          options={periods.map((value) => ({ value, label: t(`Log_Period_${value}` as TextKey) }))}
        />
      </View>
      <Input
        label={t('Log_Search')}
        placeholder={t('Log_SearchHint')}
        value={text}
        maxLength={100}
        autoCapitalize="none"
        onChangeText={setText}
      />
      <Toggle label={t('Log_Live')} hint={t('Log_LiveHint')} value={live} onChange={setLive} />
      {data?.pages[0]?.canSeeBotWide && (
        <Toggle
          label={t('Log_BotWide')}
          hint={t('Log_BotWideHint')}
          value={choice.botWide === true}
          onChange={(botWide) => set({ botWide })}
        />
      )}
      {!lines ? (
        error ? (
          <>
            <Note tone="warn">{error.message || t('Error_Block')}</Note>
            <Button icon="refresh" onPress={() => void query.refetch()}>
              {t('Error_Retry')}
            </Button>
          </>
        ) : (
          <ActivityIndicator color={colors.mint} style={{ margin: 32 }} />
        )
      ) : lines.length === 0 ? (
        <Empty title={t('Log_None')} body={t('Log_NoneBody')} />
      ) : (
        <View style={{ gap: 8, opacity: query.isPlaceholderData ? 0.5 : 1 }}>
          {lines.map((line) => (
            <Line key={line.id} line={line} />
          ))}
          {query.hasNextPage && (
            <Button busy={query.isFetchingNextPage} onPress={() => void query.fetchNextPage()}>
              {t('Log_Older')}
            </Button>
          )}
        </View>
      )}
    </Screen>
  );
}

function Line({ line }: { line: LogLine }) {
  const t = useText();
  const { person, format } = useServer();
  const [label, tone] = badges[line.level];
  return (
    <Fold
      lines={2}
      title={line.message}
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

function Code({ label, children }: { label: string; children: string }) {
  const colors = useColors();
  return (
    <View style={{ gap: 4 }}>
      <Txt size="small" tone="subtle">
        {label}
      </Txt>
      <View
        style={{ padding: 10, borderWidth: 1, borderRadius: 8, borderColor: colors.border, backgroundColor: colors.bg }}
      >
        <Txt size="caption" selectable style={{ fontFamily: 'monospace' }}>
          {children}
        </Txt>
      </View>
    </View>
  );
}

function pretty(json: string) {
  try {
    return JSON.stringify(JSON.parse(json), null, 2);
  } catch {
    return json;
  }
}
