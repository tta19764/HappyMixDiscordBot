import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  acceptVoiceSuggestion,
  addWorkHours,
  type DayOfWeek,
  dismissVoiceSuggestion,
  type MyWeek,
  removeWorkHours,
  saveMyWeek,
  type VoiceMap,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { weekdays } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { HourScale } from './HourPicker';
import { inputClass, Loaded, More, useChange } from './parts';

const hoursRefresh = [
  ['plan', 'voice'],
  ['plan', 'hours'],
  ['home', 'free'],
];

/** Average time in voice for every hour of the week, bluer for more; usual hours are underlined. */
export function HeatMap({ map }: { map: VoiceMap }) {
  const t = useText();
  const { format } = useServer();
  const [at, setAt] = useState<{ day: DayOfWeek; hour: number; minutes: number }>();
  const row = 'grid grid-cols-[2.25rem_minmax(0,1fr)] items-center gap-1.5';
  return (
    <div>
      {map.days.map(({ day, minutes, usual }) => {
        const hours = usual.flatMap((on, hour) => (on ? [format.minutes(hour * 60)] : []));
        return (
          <div key={day} className={cn(row, 'py-px')}>
            <span className="text-small text-text-muted">{format.weekday(day, 'short')}</span>
            <div
              role="img"
              aria-label={`${format.weekday(day)}: ${hours.length > 0 ? t('Voice_UsualAt', format.list(hours)) : t('Voice_NoUsual')}`}
              className="grid h-6 grid-cols-24 gap-px md:gap-0.5"
            >
              {minutes.map((value, hour) => {
                const show = () => setAt({ day, hour, minutes: value });
                return (
                  <span
                    // biome-ignore lint/suspicious/noArrayIndexKey: the index is the hour.
                    key={hour}
                    onPointerEnter={show}
                    onPointerDown={show}
                    className={cn(
                      'rounded-[2px] hover:outline-2 hover:outline-text',
                      usual[hour] && 'shadow-[inset_0_-3px_var(--hm-text)]',
                    )}
                    style={heat(value / 60)}
                  />
                );
              })}
            </div>
          </div>
        );
      })}
      <div className={row}>
        <span />
        <HourScale />
      </div>
      <p className="mt-2 min-h-4.5 text-small text-text-muted">
        {at
          ? t(
              'Voice_At',
              format.weekday(at.day),
              `${format.minutes(at.hour * 60)}–${format.minutes(at.hour * 60 + 60)}`,
              at.minutes,
            )
          : t('Voice_Point')}
      </p>
      <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1.5 text-small text-text-subtle">
        <Key share={0.15}>{t('Voice_Little')}</Key>
        <Key share={1}>{t('Voice_Whole')}</Key>
        <Key share={0.6} usual>
          {t('Voice_Usual')}
        </Key>
      </p>
    </div>
  );
}

const heat = (share: number) => ({
  background: `color-mix(in srgb, var(--hm-inherit) ${Math.round(share * 100)}%, var(--hm-surface-2))`,
});

const Key = ({ share, usual, children }: { share: number; usual?: boolean; children: string }) => (
  <span className="flex items-center gap-1.5">
    <span
      className={cn('size-3.5 rounded-[2px]', usual && 'shadow-[inset_0_-3px_var(--hm-text)]')}
      style={heat(share)}
    />
    {children}
  </span>
);

/** My voice map under the usual week, so that the two can be compared. */
export function VoiceCard() {
  const t = useText();
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.voiceMap())} skeleton="h-72">
      {(map) => (
        <Card className="p-5">
          <h2 className="text-heading font-semibold">{t('Voice_Title')}</h2>
          <p className="mt-0.5 mb-3.5 text-small text-text-subtle">
            {!map.hasData
              ? t('Voice_NotEnough', map.daysNeeded, map.hoursNeeded, map.daysCollected, map.hoursCollected)
              : `${t('Voice_Collected', map.daysCollected, map.hoursCollected)} ${t(map.steady ? 'Voice_Steady' : 'Voice_NotSteady')}`}
          </p>
          <HeatMap map={map} />
          <div className="mt-4">
            <More label={t('Work_Title')}>
              <WorkHours map={map} />
            </More>
          </div>
        </Card>
      )}
    </Loaded>
  );
}

/** Offers to take the usual week from the hours in voice. */
export function VoiceSuggestion({ week }: { week: MyWeek }) {
  const t = useText();
  const { server, queries, format } = useServer();
  const { data: map } = useQuery(queries.voiceMap());
  const path = { guildId: server.id };
  const accept = useChange({
    send: () => acceptVoiceSuggestion({ path, throwOnError: true }),
    done: 'Voice_DoneAccept',
    undo: () => () => saveMyWeek({ path, body: { days: week.days }, throwOnError: true }),
    refresh: hoursRefresh,
  });
  const dismiss = useChange({
    send: () => dismissVoiceSuggestion({ path, throwOnError: true }),
    refresh: hoursRefresh,
  });
  if (!map || map.suggested.length === 0) return null;
  const busy = accept.isPending || dismiss.isPending;
  return (
    <Card className="mb-4 flex flex-wrap items-center gap-4 p-5">
      <Icon name="voice" className="text-inherit" />
      <div className="min-w-56 flex-1">
        <h2 className="font-semibold">{t('Voice_SuggestTitle')}</h2>
        <p className="mt-0.5 text-small text-text-muted">
          {map.suggested.map((range) => `${format.weekday(range.day, 'short')} ${range.start}–${range.end}`).join(', ')}
          {'. '}
          {t('Voice_SuggestBody')}
        </p>
      </div>
      <div className="flex gap-2">
        <Button variant="primary" disabled={busy} onClick={() => accept.mutate()}>
          {t('Voice_Accept')}
        </Button>
        <Button disabled={busy} onClick={() => dismiss.mutate()}>
          {t('Voice_NotNow')}
        </Button>
      </div>
    </Card>
  );
}

function WorkHours({ map }: { map: VoiceMap }) {
  const t = useText();
  const { server, format } = useServer();
  const path = { guildId: server.id };
  const [days, setDays] = useState<DayOfWeek[]>(weekdays.slice(0, 5));
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('18:00');
  const add = useChange({
    send: () => addWorkHours({ path, body: { days, start, end }, throwOnError: true }),
    done: 'Plan_Saved',
    refresh: hoursRefresh,
  });
  const remove = useChange<string>({
    send: (id) => removeWorkHours({ path: { ...path, id }, throwOnError: true }),
    done: 'Work_Removed',
    refresh: hoursRefresh,
  });
  return (
    <>
      <p className="text-small text-text-subtle">{t('Work_Hint')}</p>
      {map.workHours.length > 0 && (
        <ul className="divide-y divide-border">
          {map.workHours.map((range) => (
            <li key={range.id} className="flex items-center gap-3 py-1">
              <span className="w-28 font-medium">{format.weekday(range.day)}</span>
              <span className="flex-1">
                {range.start}–{range.end}
              </span>
              <IconButton
                label={`${t('Hours_Remove')}: ${format.weekday(range.day)}`}
                disabled={remove.isPending}
                onClick={() => remove.mutate(range.id)}
                className="border-transparent"
              >
                <Icon name="close" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <fieldset aria-label={t('New_Weekdays')} className="flex flex-wrap gap-1.5">
        {weekdays.map((day) => {
          const on = days.includes(day);
          return (
            <Button
              key={day}
              aria-pressed={on}
              onClick={() => setDays(on ? days.filter((item) => item !== day) : [...days, day])}
              className="px-3 aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand aria-pressed:ring-inset"
            >
              {format.weekday(day, 'short')}
            </Button>
          );
        })}
      </fieldset>
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="time"
          aria-label={t('Plan_From')}
          value={start}
          onChange={(event) => setStart(event.target.value)}
          className={cn(inputClass, 'w-32')}
        />
        <span aria-hidden="true">–</span>
        <input
          type="time"
          aria-label={t('Plan_To')}
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          className={cn(inputClass, 'w-32')}
        />
        <Button disabled={days.length === 0 || !start || !end || add.isPending} onClick={() => add.mutate()}>
          {t('Work_Add')}
        </Button>
      </div>
    </>
  );
}

/** Someone's voice map. The server shows it once it is steady; the reason comes from there otherwise. */
export function MemberVoiceSheet({ memberId, open, close }: { memberId: string; open: boolean; close: () => void }) {
  const t = useText();
  const { session, queries, person } = useServer();
  const query = useQuery({ ...queries.voiceMap(memberId), enabled: open, retry: false });
  const me = memberId === session.userId;
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={me ? t('Voice_Title') : t('Voice_TitleOf', person(memberId).name)}
    >
      <Loaded query={query}>
        {(map) =>
          map.hasData ? (
            <>
              <HeatMap map={map} />
              <p className="mt-4 text-small text-text-subtle">{t('Voice_Privacy')}</p>
            </>
          ) : (
            <p className="text-text-muted">{t('Voice_NoneYet')}</p>
          )
        }
      </Loaded>
    </Sheet>
  );
}
