import { type FormEvent, useState } from 'react';
import { addStreak, removeStreak, type StreakCard, type StreaksPage, saveStreak } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { Confirm, Toggle } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { toMinutes, toTime } from '@/plan/spans';
import { useServer } from '@/shell/ServerContext';
import {
  everyText,
  goodStreak,
  mostStreakDays,
  mostStreakName,
  newStreak,
  placeOf,
  streakInput,
  streakNames,
  streakParts,
  withPlace,
} from './rules';

/** Adds a streak, or changes and removes one. */
export function EditStreak({ page, streak, close }: { page: StreaksPage; streak?: StreakCard; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [value, setValue] = useState(() => (streak ? streakInput(streak) : newStreak));
  const [removing, setRemoving] = useState(false);
  const set = (part: Partial<typeof value>) => setValue((old) => ({ ...old, ...part }));
  const save = useChange({
    refresh: streakParts,
    send: () =>
      streak
        ? saveStreak({ path: { guildId: server.id, id: streak.id }, body: value, throwOnError: true })
        : addStreak({ path: { guildId: server.id }, body: value, throwOnError: true }),
    done: 'Streaks_Saved',
    after: close,
  });
  const remove = useChange<string>({
    refresh: streakParts,
    send: (id) => removeStreak({ path: { guildId: server.id, id }, throwOnError: true }),
    done: 'Streaks_Removed',
    after: close,
  });
  if (streak && removing)
    return (
      <Confirm
        open
        close={() => setRemoving(false)}
        title={t('Streaks_Remove')}
        action={t('Streaks_Remove')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate(streak.id)}
      >
        <p className="font-medium text-text">{streak.name}</p>
        <p>{t('Streaks_RemoveAsk')}</p>
      </Confirm>
    );
  const place = placeOf(value);
  const lost = value.target === 'channel' && page.channels.every(({ id }) => id !== value.channelId);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (goodStreak(value)) save.mutate();
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t(streak ? 'Streaks_Change' : 'Streaks_Add')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="streak"
            variant="primary"
            className="flex-1"
            busy={save.isPending}
            disabled={!goodStreak(value) || (value.enabled && lost)}
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="streak" onSubmit={submit} className="space-y-4">
        <Field label={t('Streaks_Name')} hint={t('Streaks_NameHint')}>
          <input
            value={value.name}
            onChange={(event) => set({ name: event.target.value })}
            maxLength={mostStreakName}
            autoComplete="off"
            list="streak-names"
            placeholder="TikTok"
            className={inputClass}
          />
        </Field>
        <datalist id="streak-names">
          {streakNames.map((name) => (
            <option key={name} value={name} />
          ))}
        </datalist>
        <Field label={t('Streaks_DaysNow')}>
          <input
            type="number"
            inputMode="numeric"
            min={0}
            max={mostStreakDays}
            value={Number.isNaN(value.days) ? '' : value.days}
            onChange={(event) => set({ days: event.target.valueAsNumber })}
            className={inputClass}
          />
        </Field>
        <Toggle label={t('Streaks_Remind')} checked={value.enabled} onChange={(enabled) => set({ enabled })} />
        {value.enabled && (
          <>
            <Field label={t('Streaks_First')} hint={t('Streaks_FirstHint')}>
              <input
                type="time"
                required
                value={toTime(value.firstAt)}
                onChange={(event) => event.target.value && set({ firstAt: toMinutes(event.target.value) })}
                className={inputClass}
              />
            </Field>
            <Field label={t('Streaks_Again')}>
              <select
                value={value.every}
                onChange={(event) => set({ every: Number(event.target.value) })}
                className={inputClass}
              >
                {page.intervals.map((minutes) => (
                  <option key={minutes} value={minutes}>
                    {t(everyText(minutes))}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              label={t('Streaks_Where')}
              hint={lost ? t('Streaks_NoChannel') : value.target === 'channel' && t('Streaks_ChannelHint')}
            >
              <select
                value={lost ? '' : place}
                onChange={(event) => setValue((old) => withPlace(old, event.target.value))}
                className={inputClass}
              >
                {lost && <option value="" disabled />}
                <option value="message">{t('Streaks_Message')}</option>
                <option value="app">{t('Streaks_App')}</option>
                {page.channels.map(({ id, name }) => (
                  <option key={id} value={id}>
                    #{name}
                  </option>
                ))}
              </select>
            </Field>
          </>
        )}
        {streak && (
          <Button onClick={() => setRemoving(true)} className="text-danger">
            {t('Streaks_Remove')}
          </Button>
        )}
      </form>
    </Sheet>
  );
}
