import { type FormEvent, useState } from 'react';
import { addCelebration, type CelebrationCard, saveCelebration } from '@/api/generated';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Check, Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { calendarParts } from './parts';

/** 29 February of every year needs a leap year to be picked in. */
const dateOf = ({ month, day, date, year }: CelebrationCard) =>
  !year && month === 2 && day === 29 ? '2028-02-29' : date;

/** A celebration of the server's own: a new one, or one to change. */
export function EditCelebration({ celebration, close }: { celebration?: CelebrationCard; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [name, setName] = useState(celebration?.name ?? '');
  const [about, setAbout] = useState(celebration?.about ?? '');
  const [date, setDate] = useState(celebration ? dateOf(celebration) : format.dateOf(new Date()));
  const [yearly, setYearly] = useState(!celebration?.year);
  const save = useChange({
    refresh: calendarParts,
    send: () => {
      const [year = 0, month = 0, day = 0] = date.split('-').map(Number);
      const body = { name, about: about || null, month, day, year: yearly ? null : year };
      return celebration
        ? saveCelebration({ path: { guildId: server.id, id: celebration.id }, body, throwOnError: true })
        : addCelebration({ path: { guildId: server.id }, body, throwOnError: true });
    },
    done: 'Calendar_Saved',
    after: close,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (name.trim() && date) save.mutate();
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t(celebration ? 'Calendar_ChangeCelebration' : 'Calendar_AddCelebration')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="celebration"
            variant="primary"
            className="flex-1"
            busy={save.isPending}
            disabled={!name.trim() || !date}
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="celebration" onSubmit={submit} className="space-y-4">
        <Field label={t('Calendar_Name')}>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={60}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
        <Field label={t('Calendar_Date')}>
          <input
            type="date"
            value={date}
            min="1900-01-01"
            max="2099-12-31"
            onChange={(event) => setDate(event.target.value)}
            className={inputClass}
          />
        </Field>
        <Check label={t('Calendar_EveryYear')} checked={yearly} onChange={(event) => setYearly(event.target.checked)} />
        <Field label={t('Calendar_About')}>
          <textarea
            value={about}
            onChange={(event) => setAbout(event.target.value)}
            maxLength={300}
            rows={4}
            className={`${inputClass} py-2`}
          />
        </Field>
      </form>
    </Sheet>
  );
}
