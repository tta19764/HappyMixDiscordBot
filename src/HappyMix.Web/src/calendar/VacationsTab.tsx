import { useQuery } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import { addVacation, removeVacation, saveVacation, type VacationCard } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { type Action, ActionMenu } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { PersonButton } from '@/people/PersonCard';
import { Empty, Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { calendarParts } from './parts';

/** Who is on vacation now and who will be. */
export function VacationsTab() {
  const t = useText();
  const { queries } = useServer();
  const [editing, setEditing] = useState<VacationCard | 'new'>();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-72 text-text-muted">{t('Calendar_VacationsLead')}</p>
        <Button variant="primary" className="max-md:w-full" onClick={() => setEditing('new')}>
          <Icon name="plus" />
          {t('Calendar_AddVacation')}
        </Button>
      </div>
      <Loaded query={useQuery(queries.vacations)} skeleton="h-80">
        {({ today, vacations }) =>
          vacations.length === 0 ? (
            <Empty title={t('Calendar_NoVacations')} />
          ) : (
            <Card>
              <ul className="divide-y divide-border">
                {vacations.map((vacation) => (
                  <Row
                    key={vacation.id}
                    vacation={vacation}
                    now={vacation.from <= today}
                    onEdit={() => setEditing(vacation)}
                  />
                ))}
              </ul>
            </Card>
          )
        }
      </Loaded>
      {editing && (
        <EditVacation vacation={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />
      )}
    </>
  );
}

function Row({ vacation, now, onEdit }: { vacation: VacationCard; now: boolean; onEdit: () => void }) {
  const t = useText();
  const { server, session, person, format } = useServer();
  const { name, avatarUrl } = person(vacation.userId);
  const mine = vacation.userId === session.userId;
  const remove = useChange({
    refresh: calendarParts,
    send: () => removeVacation({ path: { guildId: server.id, id: vacation.id }, throwOnError: true }),
    done: 'Calendar_VacationRemoved',
    // Nobody can add a vacation for someone else.
    undo: () =>
      mine
        ? () =>
            addVacation({
              path: { guildId: server.id },
              body: { from: vacation.from, to: vacation.to, note: vacation.note },
              throwOnError: true,
            })
        : undefined,
  });
  const actions: Action[] = [
    { icon: 'bin', label: t('Calendar_Remove'), onSelect: () => remove.mutate(), danger: true },
  ];
  if (mine) actions.unshift({ icon: 'pencil', label: t('Calendar_Change'), onSelect: onEdit });
  return (
    <li className="flex items-center gap-3 p-4">
      <PersonButton id={vacation.userId} className="flex min-w-0 flex-1 items-center gap-3">
        <Avatar id={vacation.userId} name={name} url={avatarUrl} />
        <span className="min-w-0">
          <span className="block font-medium wrap-anywhere">{name}</span>
          <span className="block text-small text-text-muted wrap-anywhere">
            {format.range(vacation.from, vacation.to)}
            {vacation.note && ` · ${vacation.note}`}
          </span>
        </span>
      </PersonButton>
      {now && <Badge tone="good">{t('Calendar_OnVacation')}</Badge>}
      {(mine || server.administrator) && (
        <ActionMenu
          trigger={
            <IconButton label={t('Calendar_Actions', name)}>
              <Icon name="more" />
            </IconButton>
          }
          actions={actions}
        />
      )}
    </li>
  );
}

function EditVacation({ vacation, close }: { vacation?: VacationCard; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [from, setFrom] = useState(vacation?.from ?? format.dateOf(new Date()));
  const [to, setTo] = useState(vacation?.to ?? '');
  const [note, setNote] = useState(vacation?.note ?? '');
  const good = Boolean(from && to && to >= from);
  const save = useChange({
    refresh: calendarParts,
    send: () => {
      const body = { from, to, note: note || null };
      return vacation
        ? saveVacation({ path: { guildId: server.id, id: vacation.id }, body, throwOnError: true })
        : addVacation({ path: { guildId: server.id }, body, throwOnError: true });
    },
    done: 'Calendar_Saved',
    after: close,
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (good) save.mutate();
  };
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={t(vacation ? 'Calendar_ChangeVacation' : 'Calendar_AddVacation')}
      footer={
        <div className="flex gap-2">
          <Button
            type="submit"
            form="vacation"
            variant="primary"
            className="flex-1"
            busy={save.isPending}
            disabled={!good}
          >
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <form id="vacation" onSubmit={submit} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t('Calendar_FirstDay')}>
            <input type="date" value={from} onChange={(event) => setFrom(event.target.value)} className={inputClass} />
          </Field>
          <Field label={t('Calendar_LastDay')}>
            <input
              type="date"
              value={to}
              min={from}
              onChange={(event) => setTo(event.target.value)}
              className={inputClass}
            />
          </Field>
        </div>
        <Field label={t('Calendar_Note')} hint={t('Calendar_NoteHint')}>
          <input
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={100}
            autoComplete="off"
            className={inputClass}
          />
        </Field>
      </form>
    </Sheet>
  );
}
