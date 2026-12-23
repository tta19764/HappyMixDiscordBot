import { useState } from 'react';
import {
  type BirthdayInput,
  type MemberProfilePage,
  type ProfileBirthday,
  removeMyBirthday,
  saveMyBirthday,
  saveMyBirthdayAlerts,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button } from '@/components/ui';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Choice, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { alertTimes, daysIn } from './birthdays';

const refresh = [['profiles'], ['home'], ['members', 'birthdays'], ['calendar']];

/** The day of the birthday; on one's own page also changing it, and messages about other people's. */
export function BirthdayBlock({ profile }: { profile: MemberProfilePage }) {
  const t = useText();
  const { format } = useServer();
  const [editing, setEditing] = useState(false);
  const { birthday, mine } = profile;
  if (!birthday && !mine) return null;
  return (
    <Block
      title={t('Happening_Birthday')}
      aside={
        mine &&
        birthday && (
          <Button onClick={() => setEditing(true)} className="px-3">
            <Icon name="pencil" />
            {t('Card_Edit')}
          </Button>
        )
      }
    >
      {birthday ? (
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
          <Icon name="cake" className="text-text-muted" />
          <span className="font-medium">
            {format.dayMonth(birthdayDate(birthday))}
            {birthday.year && <span className="font-normal text-text-subtle"> {birthday.year}</span>}
          </span>
          <InDays days={birthday.inDays} />
        </p>
      ) : (
        <>
          <p className="mb-3 text-small text-text-muted">{t('Bday_None')}</p>
          <Button onClick={() => setEditing(true)} className="w-full">
            <Icon name="plus" />
            {t('Bday_Add')}
          </Button>
        </>
      )}
      {mine && (
        <>
          <Alerts chosen={mine.birthdayAlerts} />
          <Sheet open={editing} onOpenChange={setEditing} title={t('Bday_Mine')}>
            <Editor birthday={birthday} close={() => setEditing(false)} />
          </Sheet>
        </>
      )}
    </Block>
  );
}

/** The day itself in a leap year, so 29 February is one too. */
export const birthdayDate = ({ month, day }: Pick<ProfileBirthday, 'month' | 'day'>) =>
  `2024-${pad(month)}-${pad(day)}T12:00:00Z`;

export function InDays({ days }: { days: number }) {
  const t = useText();
  return (
    <Badge tone={days === 0 ? 'warn' : 'plain'}>
      {days === 0 ? t('Bday_Today') : days === 1 ? t('Bday_Tomorrow') : t.count('Bday_In', days)}
    </Badge>
  );
}

const upTo = (last: number) => Array.from({ length: last }, (_, index) => index + 1);
const pad = (value: number) => String(value).padStart(2, '0');

function Editor({ birthday, close }: { birthday: MemberProfilePage['birthday']; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [day, setDay] = useState(birthday?.day ?? 1);
  const [month, setMonth] = useState(birthday?.month ?? 1);
  const [year, setYear] = useState(birthday?.year ? String(birthday.year) : '');
  const path = { guildId: server.id };
  const send = (body: BirthdayInput) => saveMyBirthday({ path, body, throwOnError: true });
  const save = useChange({
    send: () => send({ day, month, year: year ? Number(year) : null }),
    done: 'Bday_Saved',
    after: close,
    refresh,
  });
  const remove = useChange({
    send: () => removeMyBirthday({ path, throwOnError: true }),
    done: 'Bday_Removed',
    undo: () => (birthday ? () => send({ day: birthday.day, month: birthday.month, year: birthday.year }) : undefined),
    after: close,
    refresh,
  });
  const last = daysIn(month, year ? Number(year) : undefined);
  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
        save.mutate();
      }}
    >
      <div className="grid grid-cols-[5rem_1fr_6rem] gap-3">
        <Field label={t('Bday_Day')}>
          <select
            value={Math.min(day, last)}
            onChange={(event) => setDay(Number(event.target.value))}
            className={inputClass}
          >
            {upTo(last).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </Field>
        <Field label={t('Bday_Month')}>
          <select
            value={month}
            onChange={(event) => {
              const next = Number(event.target.value);
              setMonth(next);
              setDay(Math.min(day, daysIn(next, year ? Number(year) : undefined)));
            }}
            className={inputClass}
          >
            {upTo(12).map((value) => (
              <option key={value} value={value}>
                {format.month(value)}
              </option>
            ))}
          </select>
        </Field>
        <Field label={t('Bday_Year')}>
          <input
            type="number"
            min={1900}
            max={new Date().getFullYear()}
            value={year}
            onChange={(event) => setYear(event.target.value)}
            className={inputClass}
          />
        </Field>
      </div>
      <p className="text-small text-text-subtle">{t('Bday_Hint')}</p>
      <div className="flex gap-2 border-t border-border pt-4">
        <Button type="submit" variant="primary" className="flex-1" busy={save.isPending}>
          {t('Plan_Save')}
        </Button>
        {birthday && (
          <Button className="text-danger" busy={remove.isPending} onClick={() => remove.mutate()}>
            {t('Watch_Remove')}
          </Button>
        )}
      </div>
    </form>
  );
}

/** When to hear about other members' birthdays: each time is its own message. */
function Alerts({ chosen }: { chosen: number[] }) {
  const t = useText();
  const { server, session, queries } = useServer();
  const [own, setOwn] = useState('');
  const save = useChange<number[]>({
    send: (days) => saveMyBirthdayAlerts({ path: { guildId: server.id }, body: { days }, throwOnError: true }),
    show: (birthdayAlerts, set) =>
      set(queries.profile(session.userId), (page) => ({
        ...page,
        mine: page.mine && { ...page.mine, birthdayAlerts },
      })),
    refresh: [['profiles']],
  });
  const change = (days: number) =>
    save.mutate(
      chosen.includes(days) ? chosen.filter((item) => item !== days) : [...chosen, days].toSorted((a, b) => a - b),
    );
  const full = chosen.length >= 10;
  const typed = own === '' ? Number.NaN : Number(own);
  const good = Number.isInteger(typed) && typed >= 0 && typed <= 365 && !chosen.includes(typed);
  return (
    <fieldset className="mt-5 border-t border-border pt-4">
      <legend className="sr-only">{t('Bday_Alerts')}</legend>
      <p aria-hidden="true" className="font-medium">
        {t('Bday_Alerts')}
      </p>
      <p className="mb-3 text-small text-text-subtle">{t('Bday_AlertsHint')}</p>
      <div className="grid grid-cols-2 gap-2">
        {alertTimes(chosen).map((days) => (
          <Choice
            key={days}
            aria-pressed={chosen.includes(days)}
            disabled={full && !chosen.includes(days)}
            onClick={() => change(days)}
            className="min-h-10 px-3 py-1.5 text-small disabled:opacity-45 max-md:min-h-11"
          >
            <span className="flex-1">{days === 0 ? t('Bday_OnDay') : t.count('Bday_Before', days)}</span>
            {chosen.includes(days) && <Icon name="check" className="size-4.5 text-brand" />}
          </Choice>
        ))}
      </div>
      <form
        className="mt-3 flex items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          if (!good || full) return;
          change(typed);
          setOwn('');
        }}
      >
        <Field label={t('Bday_Own')} className="flex-1">
          <input
            type="number"
            min={0}
            max={365}
            value={own}
            onChange={(event) => setOwn(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Button type="submit" disabled={!good || full}>
          {t('Grp_Add')}
        </Button>
      </form>
    </fieldset>
  );
}
