import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { addStreak, removeStreak, type StreakCard, type StreaksPage, saveStreak } from '@/api/generated';
import {
  everyText,
  goodStreak,
  mostStreakName,
  newStreak,
  placeOf,
  streakInput,
  streakNames,
  streakParts,
  withPlace,
} from '@/streaks/rules';
import { useChange } from '../../src/changes';
import { LoadedPage } from '../../src/LoadedPage';
import { Select, TimeStepper } from '../../src/pickers';
import { useServer, useText } from '../../src/server';
import { BackButton, Button, Confirm, Input, Screen, Toggle, Txt } from '../../src/ui';

/** Adds a streak, or changes and removes one. */
export default function EditStreakPage() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const { queries } = useServer();
  return (
    <LoadedPage query={useQuery(queries.streaks)} back="/streaks">
      {(page) => <EditStreak key={id} page={page} streak={page.streaks.find((one) => one.id === id)} />}
    </LoadedPage>
  );
}

function EditStreak({ page, streak }: { page: StreaksPage; streak?: StreakCard }) {
  const t = useText();
  const { server } = useServer();
  const [value, setValue] = useState(() => (streak ? streakInput(streak) : newStreak));
  const [removing, setRemoving] = useState(false);
  const set = (part: Partial<typeof value>) => setValue((old) => ({ ...old, ...part }));
  const save = useChange({
    parts: streakParts,
    send: () =>
      streak
        ? saveStreak({ path: { guildId: server.id, id: streak.id }, body: value, throwOnError: true })
        : addStreak({ path: { guildId: server.id }, body: value, throwOnError: true }),
    done: () => t('Streaks_Saved'),
    after: () => router.back(),
  });
  const remove = useChange<string>({
    parts: streakParts,
    send: (id) => removeStreak({ path: { guildId: server.id, id }, throwOnError: true }),
    done: () => t('Streaks_Removed'),
    after: () => router.back(),
  });
  const lost = value.target === 'channel' && page.channels.every(({ id }) => id !== value.channelId);
  return (
    <Screen
      footer={
        <Button
          kind="primary"
          busy={save.isPending}
          disabled={!goodStreak(value) || (value.enabled && lost)}
          onPress={() => save.mutate()}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <BackButton to="/streaks" />
      <Txt size="title">{t(streak ? 'Streaks_Change' : 'Streaks_Add')}</Txt>
      <Input
        label={t('Streaks_Name')}
        hint={t('Streaks_NameHint')}
        value={value.name}
        onChangeText={(name) => set({ name })}
        maxLength={mostStreakName}
      />
      {!streak && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {streakNames.map((name) => (
            <Button key={name} selected={value.name === name} onPress={() => set({ name })}>
              {name}
            </Button>
          ))}
        </View>
      )}
      <Input
        label={t('Streaks_DaysNow')}
        value={Number.isNaN(value.days) ? '' : String(value.days)}
        onChangeText={(text) => {
          const digits = text.replace(/\D/g, '');
          set({ days: digits ? Number(digits) : Number.NaN });
        }}
        keyboardType="number-pad"
        maxLength={5}
      />
      <Toggle label={t('Streaks_Remind')} value={value.enabled} onChange={(enabled) => set({ enabled })} />
      {value.enabled && (
        <>
          <TimeStepper
            label={t('Streaks_First')}
            value={value.firstAt}
            most={23 * 60 + 59}
            onChange={(firstAt) => set({ firstAt })}
          />
          <Txt size="caption" tone="subtle">
            {t('Streaks_FirstHint')}
          </Txt>
          <Txt size="small" bold>
            {t('Streaks_Again')}
          </Txt>
          <Select
            label={t('Streaks_Again')}
            value={`${value.every}`}
            options={page.intervals.map((minutes) => ({ value: `${minutes}`, label: t(everyText(minutes)) }))}
            onChange={(every) => set({ every: Number(every) })}
          />
          <Txt size="small" bold>
            {t('Streaks_Where')}
          </Txt>
          <Select
            label={t('Streaks_Where')}
            value={placeOf(value)}
            options={[
              { value: 'message', label: t('Streaks_Message') },
              { value: 'app', label: t('Streaks_App') },
              ...page.channels.map(({ id, name }) => ({ value: id, label: `#${name}` })),
            ]}
            onChange={(place) => setValue((old) => withPlace(old, place))}
          />
          {value.target === 'channel' && (
            <Txt size="caption" tone={lost ? 'warn' : 'subtle'}>
              {t(lost ? 'Streaks_NoChannel' : 'Streaks_ChannelHint')}
            </Txt>
          )}
        </>
      )}
      {streak && (
        <>
          <Button kind="danger" icon="bin" onPress={() => setRemoving(true)}>
            {t('Streaks_Remove')}
          </Button>
          <Confirm
            open={removing}
            close={() => setRemoving(false)}
            title={t('Streaks_Remove')}
            body={`${streak.name}. ${t('Streaks_RemoveAsk')}`}
            action={t('Streaks_Remove')}
            busy={remove.isPending}
            onConfirm={() => remove.mutate(streak.id)}
          />
        </>
      )}
    </Screen>
  );
}
