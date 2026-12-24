import { useState } from 'react';
import { View } from 'react-native';
import {
  type BirthdayInput,
  type MemberProfilePage,
  removeMyBirthday,
  saveMyBirthday,
  saveMyBirthdayAlerts,
} from '@/api/generated';
import { alertTimes, daysIn } from '@/people/birthdays';
import { useChange } from '../changes';
import { Choice, Select } from '../pickers';
import { useServer, useText } from '../server';
import { Badge, Button, IconButton, Input, Section, Sheet, Txt } from '../ui';

const parts = [['profiles'], ['home'], ['members', 'birthdays'], ['calendar']];

/** The day of the birthday; on one's own page also changing it, and messages about other people's. */
export function Birthday({ profile: { birthday, mine } }: { profile: MemberProfilePage }) {
  const t = useText();
  const { format } = useServer();
  const [editing, setEditing] = useState(false);
  if (!birthday && !mine) return null;
  return (
    <Section
      title={t('Happening_Birthday')}
      aside={mine && birthday && <IconButton icon="pencil" label={t('Card_Edit')} onPress={() => setEditing(true)} />}
    >
      {birthday ? (
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          {/* In a leap year, so 29 February is a day too. */}
          <Txt>{`${format.dayMonth(new Date(Date.UTC(2024, birthday.month - 1, birthday.day, 12)))}${birthday.year ? ` ${birthday.year}` : ''}`}</Txt>
          <Badge tone={birthday.inDays === 0 ? 'warn' : 'plain'}>
            {birthday.inDays === 0
              ? t('Bday_Today')
              : birthday.inDays === 1
                ? t('Bday_Tomorrow')
                : t.count('Bday_In', birthday.inDays)}
          </Badge>
        </View>
      ) : (
        <>
          <Txt size="small" tone="muted">
            {t('Bday_None')}
          </Txt>
          <Button icon="plus" onPress={() => setEditing(true)}>
            {t('Bday_Add')}
          </Button>
        </>
      )}
      {mine && <Alerts chosen={mine.birthdayAlerts} />}
      {editing && <Editor birthday={birthday} close={() => setEditing(false)} />}
    </Section>
  );
}

const upTo = (last: number) => Array.from({ length: last }, (_, index) => String(index + 1));

function Editor({ birthday, close }: { birthday: MemberProfilePage['birthday']; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [month, setMonth] = useState(birthday?.month ?? 1);
  const [chosenDay, setDay] = useState(birthday?.day ?? 1);
  const [year, setYear] = useState(birthday?.year ? String(birthday.year) : '');
  const path = { guildId: server.id };
  const typed = year.trim() ? Number(year) : null;
  const goodYear = typed === null || (Number.isInteger(typed) && typed >= 1900 && typed <= new Date().getFullYear());
  const last = daysIn(month, (goodYear && typed) || undefined);
  const day = Math.min(chosenDay, last);
  const send = (body: BirthdayInput) => saveMyBirthday({ path, body, throwOnError: true });
  const save = useChange({
    parts,
    send: () => send({ day, month, year: typed }),
    done: () => t('Bday_Saved'),
    after: close,
  });
  const remove = useChange({
    parts,
    send: () => removeMyBirthday({ path, throwOnError: true }),
    done: () => t('Bday_Removed'),
    undo: () => (birthday ? () => send({ day: birthday.day, month: birthday.month, year: birthday.year }) : undefined),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Bday_Mine')}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Select
          label={t('Bday_Day')}
          value={String(day)}
          onChange={(value) => setDay(Number(value))}
          options={upTo(last).map((value) => ({ value, label: value }))}
        />
        <Select
          label={t('Bday_Month')}
          value={String(month)}
          onChange={(value) => setMonth(Number(value))}
          options={upTo(12).map((value) => ({ value, label: format.month(`2024-${value.padStart(2, '0')}-01`) }))}
        />
      </View>
      <Input
        label={t('Bday_Year')}
        hint={t('Bday_Hint')}
        value={year}
        onChangeText={setYear}
        inputMode="numeric"
        maxLength={4}
      />
      <Button kind="primary" busy={save.isPending} disabled={!goodYear} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
      {birthday && (
        <Button kind="danger" busy={remove.isPending} onPress={() => remove.mutate()}>
          {t('Watch_Remove')}
        </Button>
      )}
    </Sheet>
  );
}

const most = 10;

/** When to hear about other members' birthdays: each time is its own message. */
function Alerts({ chosen }: { chosen: number[] }) {
  const t = useText();
  const { server, session, queries } = useServer();
  const [open, setOpen] = useState(false);
  const [own, setOwn] = useState('');
  const save = useChange<number[]>({
    parts: [['profiles']],
    send: (days) => saveMyBirthdayAlerts({ path: { guildId: server.id }, body: { days }, throwOnError: true }),
    show: (birthdayAlerts, set) =>
      set(queries.profile(session.userId), (page) => ({
        ...page,
        mine: page.mine && { ...page.mine, birthdayAlerts },
      })),
  });
  const change = (days: number) =>
    save.mutate(
      chosen.includes(days) ? chosen.filter((item) => item !== days) : [...chosen, days].sort((a, b) => a - b),
    );
  const full = chosen.length >= most;
  const typed = own.trim() ? Number(own) : Number.NaN;
  const good = Number.isInteger(typed) && typed >= 0 && typed <= 365 && !chosen.includes(typed);
  return (
    <>
      <Button icon="bell" onPress={() => setOpen(true)}>
        {t('Bday_Alerts')}
      </Button>
      <Sheet open={open} close={() => setOpen(false)} title={t('Bday_Alerts')}>
        <Txt size="small" tone="muted">
          {t('Bday_AlertsHint')}
        </Txt>
        {alertTimes(chosen).map((days) => (
          <Choice
            key={days}
            label={days === 0 ? t('Bday_OnDay') : t.count('Bday_Before', days)}
            selected={chosen.includes(days)}
            disabled={full && !chosen.includes(days)}
            onPress={() => change(days)}
          />
        ))}
        <Input label={t('Bday_Own')} value={own} onChangeText={setOwn} inputMode="numeric" maxLength={3} />
        <Button
          icon="plus"
          disabled={!good || full}
          onPress={() => {
            change(typed);
            setOwn('');
          }}
        >
          {t('Grp_Add')}
        </Button>
        <Button onPress={() => setOpen(false)}>{t('Close')}</Button>
      </Sheet>
    </>
  );
}
