import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import {
  addCelebration,
  type CelebrationCard,
  type CelebrationKind,
  removeCelebration,
  showCelebration,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card, IconButton } from '@/components/ui';
import { ActionMenu } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { EditCelebration } from './EditCelebration';
import { aboutOf, calendarParts, kindTexts, kindTones, nameOf } from './parts';

/** Every celebration: administrators turn them on and off, and members add their own. */
export function CelebrationsTab() {
  const t = useText();
  const { queries } = useServer();
  const [kind, setKind] = useState<CelebrationKind | 'all'>('all');
  const [text, setText] = useState('');
  const [editing, setEditing] = useState<CelebrationCard | 'new'>();
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <p className="min-w-0 flex-1 basis-72 text-text-muted">{t('Calendar_CelebrationsLead')}</p>
        <Button variant="primary" className="max-md:w-full" onClick={() => setEditing('new')}>
          <Icon name="plus" />
          {t('Calendar_AddCelebration')}
        </Button>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Calendar_Celebrations')}
          value={kind}
          onChange={setKind}
          options={[
            { value: 'all', label: t('Calendar_All') },
            { value: 'ukrainian', label: t('Calendar_Ukrainian') },
            { value: 'international', label: t('Calendar_International') },
            { value: 'own', label: t('Calendar_Own') },
          ]}
        />
        <input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          aria-label={t('Calendar_Search')}
          placeholder={t('Calendar_Search')}
          className={cn(inputClass, 'md:ml-auto md:max-w-72')}
        />
      </div>
      <Loaded query={useQuery(queries.celebrations)} skeleton="h-120">
        {(list) => {
          const found = list.filter(
            (item) =>
              (kind === 'all' || item.kind === kind) &&
              nameOf(t, item).toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()),
          );
          if (found.length === 0)
            return <Empty title={t(kind === 'own' && !text.trim() ? 'Calendar_NoOwn' : 'Calendar_NothingFound')} />;
          return (
            <Card>
              <ul className="divide-y divide-border">
                {found.map((item) => (
                  <Row key={item.id} item={item} onEdit={() => setEditing(item)} />
                ))}
              </ul>
            </Card>
          );
        }}
      </Loaded>
      {editing && (
        <EditCelebration celebration={editing === 'new' ? undefined : editing} close={() => setEditing(undefined)} />
      )}
    </>
  );
}

function Row({ item, onEdit }: { item: CelebrationCard; onEdit: () => void }) {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const name = nameOf(t, item);
  const about = aboutOf(t, item);
  const turn = useChange<boolean>({
    refresh: calendarParts,
    send: (shown) =>
      showCelebration({ path: { guildId: server.id, id: item.id }, body: { shown }, throwOnError: true }),
    show: (shown, set) =>
      set(queries.celebrations, (all) => all.map((one) => (one.id === item.id ? { ...one, shown } : one))),
  });
  const remove = useChange({
    refresh: calendarParts,
    send: () => removeCelebration({ path: { guildId: server.id, id: item.id }, throwOnError: true }),
    done: () => t('Calendar_Removed', name),
    // Added again it would belong to the administrator who removed it.
    undo: () => () =>
      addCelebration({
        path: { guildId: server.id },
        body: { name, about: item.about, month: item.month, day: item.day, year: item.year },
        throwOnError: true,
      }),
  });
  return (
    <li className="flex items-start gap-3 p-4 md:gap-5">
      <span className="w-16 shrink-0 text-small font-semibold md:w-28">
        {item.year ? format.date(noon(item.date)) : format.dayShortMonth(noon(item.date))}
      </span>
      <div className={cn('min-w-0 flex-1', !item.shown && 'opacity-60')}>
        <p className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-medium wrap-anywhere">{name}</span>
          <Badge tone={kindTones[item.kind]}>{t(kindTexts[item.kind])}</Badge>
          {!item.shown && <Badge>{t('Calendar_Off')}</Badge>}
        </p>
        {about && <p className="mt-1 max-w-prose text-small text-text-muted wrap-anywhere">{about}</p>}
        {item.addedBy && (
          <p className="mt-1 text-caption text-text-subtle">{t('Calendar_AddedBy', person(item.addedBy).name)}</p>
        )}
      </div>
      {item.canChange && (
        <ActionMenu
          trigger={
            <IconButton label={t('Calendar_Actions', name)}>
              <Icon name="more" />
            </IconButton>
          }
          actions={[
            { icon: 'pencil', label: t('Calendar_Change'), onSelect: onEdit },
            { icon: 'bin', label: t('Calendar_Remove'), onSelect: () => remove.mutate(), danger: true },
          ]}
        />
      )}
      {server.administrator && (
        <label className="flex size-9.5 shrink-0 cursor-pointer items-center justify-center max-md:size-11">
          <input
            type="checkbox"
            aria-label={t('Calendar_ShowIt', name)}
            checked={item.shown}
            onChange={(event) => turn.mutate(event.target.checked)}
            className="size-4.5 accent-brand"
          />
        </label>
      )}
    </li>
  );
}
