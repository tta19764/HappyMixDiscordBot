import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { type MouseEvent, type ReactNode, useState } from 'react';
import { type RoleRow, type RolesPage, setRoleOrder } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { RoleDot } from '@/people/RoleChips';
import { Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note } from '../parts';
import {
  isStale,
  type OrderDraft,
  orderTrouble,
  reordered,
  rolesIn,
  wantedOrder,
  withMove,
  withoutLastMove,
} from './order';
import { touched, useRoleName } from './parts';

/** How the roles stand on the server. Moves are collected and sent together; the server says whether they are allowed. */
export function Order({ page }: { page: RolesPage }) {
  const t = useText();
  const roleName = useRoleName();
  const { server, queries, format } = useServer();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<OrderDraft>();
  const [view, setView] = useState<'all' | 'groups'>('all');
  const order = wantedOrder(page, draft);
  const stale = isStale(page, draft);
  const check = useQuery({
    ...queries.roleOrder(draft?.base ?? order, order),
    enabled: !!draft && !stale,
  });
  const trouble = draft && !stale ? orderTrouble(t, page, check.data, roleName) : undefined;
  const save = useChange<OrderDraft>({
    send: ({ base }) =>
      setRoleOrder({ path: { guildId: server.id }, body: { before: base, order }, throwOnError: true }),
    done: 'Role_Order_Saved',
    after: () => {
      cache.setQueryData(queries.roles.queryKey, (old) => old && reordered(old, order));
      setDraft(undefined);
    },
    refresh: touched,
  });
  const leaving = useBlocker({
    shouldBlockFn: () => !!draft,
    enableBeforeUnload: () => !!draft,
    withResolver: true,
  });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const roles = rolesIn(page, order, view === 'groups');
  const locked = roles.filter(({ lock }) => lock);
  const free = roles.filter(({ lock }) => !lock);
  const ids = free.map(({ id }) => id);
  const move = (id: string, over: string | undefined) => {
    if (over && !save.isPending) setDraft(withMove(page, draft, id, over));
  };
  return (
    <>
      <p className="mb-4 max-w-prose text-text-muted">{t('Role_Order_Lead')}</p>
      <div className="mb-4">
        <Segments
          label={t('Ev_Show')}
          value={view}
          onChange={setView}
          options={(['all', 'groups'] as const).map((value) => ({
            value,
            label: (
              <>
                {t(value === 'all' ? 'Role_View_all' : 'Role_Order_Groups')}
                <span className="font-normal text-text-subtle">
                  {format.number(rolesIn(page, order, value === 'groups').length)}
                </span>
              </>
            ),
          }))}
        />
      </div>
      {page.roles.some(({ lock }) => lock === 'aboveBot') && (
        <div className="mb-4">
          <Note>{t('Role_Order_AboveBot')}</Note>
        </div>
      )}
      <Card>
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragEnd={({ active, over }) => move(String(active.id), over ? String(over.id) : undefined)}
        >
          <ol className="divide-y divide-border">
            {locked.map((role) => (
              <li key={role.id} className="flex min-h-14 items-center gap-2 px-2 md:min-h-12">
                <span className="grid size-9 shrink-0 place-items-center text-text-subtle max-md:size-11">
                  <Icon name="lock" />
                </span>
                <RoleWords role={role} />
              </li>
            ))}
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              {free.map((role, index) => (
                <MovableRole
                  key={role.id}
                  role={role}
                  inTheWay={trouble?.roles.has(role.id) ?? false}
                  onUp={index > 0 ? () => move(role.id, ids[index - 1]) : undefined}
                  onDown={index < ids.length - 1 ? () => move(role.id, ids[index + 1]) : undefined}
                />
              ))}
            </SortableContext>
          </ol>
        </DndContext>
      </Card>
      {draft && (
        <Card className="page-in sticky bottom-4 z-20 mt-4 space-y-3 border-border-strong p-3 pl-4 shadow-lg max-md:bottom-22">
          <div role="status" className="text-small">
            {stale ? (
              <p className="text-warn">{t('Role_Order_Stale')}</p>
            ) : check.isError ? (
              <p className="text-warn">{check.error.message || t('Error_Block')}</p>
            ) : trouble ? (
              <>
                <p className="text-warn">{trouble.text}</p>
                {trouble.pairs.length > 0 && (
                  <ul className="mt-1 font-medium">
                    {trouble.pairs.map((pair) => (
                      <li key={pair} className="wrap-anywhere">
                        {pair}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            ) : (
              <p className="font-medium">{t('Set_Unsaved')}</p>
            )}
          </div>
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="quiet" onClick={() => setDraft(undefined)} disabled={save.isPending}>
              {t('Set_Discard')}
            </Button>
            <Button onClick={() => setDraft(withoutLastMove(draft))} disabled={save.isPending || stale}>
              {t('Role_Order_Back')}
            </Button>
            <Button
              variant="primary"
              busy={save.isPending}
              disabled={stale || !check.data?.allowed}
              onClick={() => save.mutate(draft)}
            >
              {t('Plan_Save')}
            </Button>
          </div>
        </Card>
      )}
      <Confirm
        open={leaving.status === 'blocked'}
        close={() => leaving.reset?.()}
        title={t('Set_LeaveTitle')}
        action={t('Set_LeaveAction')}
        onConfirm={() => leaving.proceed?.()}
      >
        <p>{t('Role_Order_LeaveBody')}</p>
      </Confirm>
    </>
  );
}

/** A role's name, who has it or why it stays, and whether Discord's member list has a group for it. */
function RoleWords({ role, inTheWay = false }: { role: RoleRow; inTheWay?: boolean }) {
  const t = useText();
  const roleName = useRoleName();
  const hint = role.lock
    ? t(`Role_Lock_${role.lock}`)
    : role.people.length > 0 && t.count('Role_PeopleCount', role.people.length);
  return (
    <>
      <RoleDot color={role.color} className="size-3 shrink-0" />
      <span className="min-w-0 flex-1 py-1.5">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span className={cn('max-w-full truncate font-medium', inTheWay && 'text-warn')}>{roleName(role)}</span>
          {role.hoisted && <Badge tone="info">{t('Role_Order_Group')}</Badge>}
        </span>
        {hint && <span className="block text-caption text-text-subtle">{hint}</span>}
      </span>
    </>
  );
}

const small =
  'grid size-9 shrink-0 place-items-center rounded-control text-text-subtle hover:bg-hover hover:text-text disabled:pointer-events-none disabled:opacity-25 max-md:size-11';

function MovableRole({
  role,
  inTheWay,
  onUp,
  onDown,
}: {
  role: RoleRow;
  inTheWay: boolean;
  onUp: (() => void) | undefined;
  onDown: (() => void) | undefined;
}) {
  const t = useText();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: role.id,
  });
  const arrow = (label: string, icon: ReactNode, onClick: (() => void) | undefined) => (
    <button
      type="button"
      aria-label={label}
      disabled={!onClick}
      onClick={({ currentTarget }: MouseEvent<HTMLButtonElement>) => {
        onClick?.();
        // The row moves in the page, which takes the focus from the button.
        requestAnimationFrame(() => currentTarget.focus());
      }}
      className={small}
    >
      {icon}
    </button>
  );
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'flex min-h-14 items-center gap-2 px-2 md:min-h-12',
        isDragging && 'relative z-10 rounded-control bg-surface-2 shadow-float',
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={t('EditHome_Drag', role.name)}
        className={cn(small, 'cursor-grab touch-none active:cursor-grabbing')}
      >
        <Icon name="grip" />
      </button>
      <RoleWords role={role} inTheWay={inTheWay} />
      <span className="flex shrink-0">
        {arrow(t('EditHome_Up', role.name), <Icon name="up" className="size-4.5" />, onUp)}
        {arrow(t('EditHome_Down', role.name), <Icon name="chevron" className="size-4.5" />, onDown)}
      </span>
    </li>
  );
}
