import { useState } from 'react';
import { addWorkHours, type DayOfWeek, removeWorkHours, type VoiceMap } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, Card, IconButton } from '@/components/ui';
import { weekdays } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { inputClass, useChange } from './parts';
import { toMinutes } from './spans';
import { WeekdayPicker } from './WeekdayPicker';
import { coveredDays, groupWork, type WorkGroup } from './work';

const refresh = [
  ['plan', 'voice'],
  ['plan', 'hours'],
  ['home', 'free'],
];

/** "I work while in voice": the same hours of several days are one row, whose days switch on and off. */
export function WorkHours({ map }: { map: VoiceMap }) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id };
  const [open, setOpen] = useState(false);
  const [opened, setOpened] = useState(0);
  const put = ({ start, end }: WorkGroup, days: DayOfWeek[]) =>
    addWorkHours({ path, body: { days, start, end }, throwOnError: true });
  const add = useChange<{ group: WorkGroup; day: DayOfWeek }>({
    send: ({ group, day }) => put(group, [day]),
    refresh,
  });
  const remove = useChange<{ group: WorkGroup; days: DayOfWeek[] }>({
    send: ({ group, days }) =>
      Promise.all(
        days.flatMap((day) =>
          (group.ids[day] ?? []).map((id) => removeWorkHours({ path: { ...path, id }, throwOnError: true })),
        ),
      ),
    done: 'Work_Removed',
    undo:
      ({ group, days }) =>
      () =>
        put(group, days),
    refresh,
  });
  const busy = add.isPending || remove.isPending;
  const groups = groupWork(map.workHours);
  return (
    <Card className="p-5">
      <div className="flex flex-wrap items-start gap-3">
        <div className="min-w-56 flex-1">
          <h2 className="text-heading font-semibold">{t('Work_Title')}</h2>
          <p className="mt-0.5 text-small text-text-subtle">{t('Work_Hint')}</p>
        </div>
        <Button
          onClick={() => {
            setOpened(opened + 1);
            setOpen(true);
          }}
        >
          <Icon name="plus" />
          {t('Work_Add')}
        </Button>
      </div>
      {groups.length > 0 && (
        <ul className="mt-4 space-y-2">
          {groups.map((group) => {
            const time = `${group.start}–${group.end}`;
            return (
              <li
                key={time}
                className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 rounded-card border border-border p-3 md:grid-cols-[7.5rem_minmax(0,1fr)_auto]"
              >
                <span className="font-semibold tabular-nums">{time}</span>
                <WeekdayPicker
                  label={time}
                  value={group.days}
                  disabled={busy ? weekdays : []}
                  onChange={(_, day) =>
                    group.days.includes(day) ? remove.mutate({ group, days: [day] }) : add.mutate({ group, day })
                  }
                  className="max-md:col-span-2 max-md:row-start-2"
                />
                <IconButton
                  label={`${t('Hours_Remove')}: ${time}`}
                  disabled={busy}
                  onClick={() => remove.mutate({ group, days: group.days })}
                  className="border-transparent"
                >
                  <Icon name="close" />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      <AddWorkHours key={opened} map={map} open={open} close={() => setOpen(false)} />
    </Card>
  );
}

function AddWorkHours({ map, open, close }: { map: VoiceMap; open: boolean; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [start, setStart] = useState('09:00');
  const [end, setEnd] = useState('18:00');
  const [days, setDays] = useState<DayOfWeek[]>(weekdays.slice(0, 5));
  const same = start === end;
  // Days that have these hours already can't be picked again.
  const covered = start && end && !same ? coveredDays(map.workHours, toMinutes(start), toMinutes(end)) : [];
  const chosen = days.filter((day) => !covered.includes(day));
  const add = useChange({
    send: () => addWorkHours({ path: { guildId: server.id }, body: { days: chosen, start, end }, throwOnError: true }),
    done: 'Plan_Saved',
    after: close,
    refresh,
  });
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Work_Add')}
      description={t('Work_Hint')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          busy={add.isPending}
          disabled={chosen.length === 0 || !start || !end || same}
          onClick={() => add.mutate()}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <div className="mb-5 flex items-center gap-2">
        <input
          type="time"
          aria-label={t('Plan_From')}
          value={start}
          onChange={(event) => setStart(event.target.value)}
          className={inputClass}
        />
        <span aria-hidden="true">–</span>
        <input
          type="time"
          aria-label={t('Plan_To')}
          value={end}
          onChange={(event) => setEnd(event.target.value)}
          className={inputClass}
        />
      </div>
      <WeekdayPicker value={chosen} onChange={setDays} disabled={covered} />
      {covered.length > 0 && <p className="mt-2 text-small text-text-subtle">{t('Work_Covered')}</p>}
    </Sheet>
  );
}
