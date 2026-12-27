import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMemo, useRef, useState } from 'react';
import { PanResponder, View } from 'react-native';
import {
  isStale,
  type OrderDraft,
  orderTrouble,
  reordered,
  rolesIn,
  wantedOrder,
  withMove,
  withoutLastMove,
} from '@/admin/roles/order';
import { type RoleRow, type RolesPage, setRoleOrder } from '@/api/generated';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Icon, IconButton, Segments, Txt } from '../ui';
import { aside, landing } from './drag';
import { Note, RoleDot, touched, useRoleName } from './parts';

/** The order somebody is making. It lives outside the list, so it stays while they look at the other tabs. */
export function useRoleOrder(page: RolesPage | undefined) {
  const t = useText();
  const roleName = useRoleName();
  const { server, queries } = useServer();
  const cache = useQueryClient();
  const [draft, setDraft] = useState<OrderDraft>();
  const order = page ? wantedOrder(page, draft) : [];
  const stale = !!page && isStale(page, draft);
  const check = useQuery({ ...queries.roleOrder(draft?.base ?? order, order), enabled: !!draft && !stale });
  const save = useChange<OrderDraft>({
    send: ({ base }) =>
      setRoleOrder({ path: { guildId: server.id }, body: { before: base, order }, throwOnError: true }),
    done: () => t('Role_Order_Saved'),
    after: () => {
      cache.setQueryData(queries.roles.queryKey, (old) => old && reordered(old, order));
      setDraft(undefined);
    },
    parts: touched,
  });
  return {
    draft,
    order,
    stale,
    saving: save.isPending,
    failed: check.error?.message,
    allowed: !stale && !!check.data?.allowed,
    trouble: page && draft && !stale ? orderTrouble(t, page, check.data, roleName) : undefined,
    move: (id: string, over: string | undefined) => {
      if (page && over && !save.isPending) setDraft(withMove(page, draft, id, over));
    },
    undo: () => setDraft(draft && withoutLastMove(draft)),
    discard: () => setDraft(undefined),
    save: () => draft && save.mutate(draft),
  };
}
type RoleOrder = ReturnType<typeof useRoleOrder>;

/** Stays under the list while there is something to save, and says why it can't be. */
export function OrderBar({ state }: { state: RoleOrder }) {
  const t = useText();
  const { stale, trouble, failed, saving, allowed } = state;
  const wrong = stale ? t('Role_Order_Stale') : (failed ?? trouble?.text);
  return (
    <>
      <View accessibilityLiveRegion="polite" style={{ gap: 2 }}>
        <Txt size="small" bold={!wrong} tone={wrong ? 'warn' : 'text'}>
          {wrong ?? t('Set_Unsaved')}
        </Txt>
        {!stale &&
          trouble?.pairs.map((pair) => (
            <Txt key={pair} size="small" bold>
              {pair}
            </Txt>
          ))}
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        <Button kind="quiet" disabled={saving} onPress={state.discard}>
          {t('Set_Discard')}
        </Button>
        <Button disabled={saving || stale} style={{ flexGrow: 1 }} onPress={state.undo}>
          {t('Role_Order_Back')}
        </Button>
        <Button kind="primary" busy={saving} disabled={!allowed} style={{ flexGrow: 1 }} onPress={state.save}>
          {t('Plan_Save')}
        </Button>
      </View>
    </>
  );
}

/** How the roles stand on the server: moved by dragging the handle or with the arrows. */
export function Order({ page, state }: { page: RolesPage; state: RoleOrder }) {
  const t = useText();
  const colors = useColors();
  const [view, setView] = useState<'all' | 'groups'>('all');
  const [drag, setDrag] = useState<{ id: string; dy: number }>();
  const heights = useRef(new Map<string, number>());
  const roles = rolesIn(page, state.order, view === 'groups');
  const free = roles.filter(({ lock }) => !lock);
  const ids = free.map(({ id }) => id);
  const sizes = () => ids.map((id) => heights.current.get(id) ?? 0);
  const from = drag ? ids.indexOf(drag.id) : -1;
  const to = drag ? landing(sizes(), from, drag.dy) : -1;
  const drop = (id: string, dy: number) => {
    setDrag(undefined);
    state.move(id, ids[landing(sizes(), ids.indexOf(id), dy)]);
  };
  const border = { borderTopWidth: 1, borderColor: colors.border };
  return (
    <>
      <Txt tone="muted">{t('Role_Order_Lead')}</Txt>
      <Segments
        value={view}
        onChange={setView}
        options={(['all', 'groups'] as const).map((value) => ({
          value,
          label: `${t(value === 'all' ? 'Role_View_all' : 'Role_Order_Groups')} ${rolesIn(page, state.order, value === 'groups').length}`,
        }))}
      />
      {page.roles.some(({ lock }) => lock === 'aboveBot') && <Note text={t('Role_Order_AboveBot')} />}
      <View style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 12, backgroundColor: colors.surface }}>
        {roles.map((role, index) => {
          const at = ids.indexOf(role.id);
          const held = drag?.id === role.id;
          const shift = held ? drag.dy : drag && at >= 0 ? aside(at, from, to, heights.current.get(drag.id) ?? 0) : 0;
          return (
            <View
              key={role.id}
              onLayout={({ nativeEvent: { layout } }) => heights.current.set(role.id, layout.height)}
              style={[
                { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 56, paddingHorizontal: 4 },
                index > 0 && border,
                { transform: [{ translateY: shift }] },
                held && { zIndex: 1, elevation: 4, borderRadius: 8, backgroundColor: colors.surface2 },
              ]}
            >
              {role.lock ? (
                <View style={{ width: 44, alignItems: 'center' }}>
                  <Icon name="lock" color={colors.subtle} />
                </View>
              ) : (
                <Handle
                  name={role.name}
                  onDrag={(dy) => setDrag({ id: role.id, dy })}
                  onDrop={(dy) => drop(role.id, dy)}
                  onCancel={() => setDrag(undefined)}
                />
              )}
              <RoleWords role={role} inTheWay={state.trouble?.roles.has(role.id) ?? false} />
              {!role.lock && (
                <View style={{ flexDirection: 'row' }}>
                  <IconButton
                    icon="up"
                    label={t('EditHome_Up', role.name)}
                    disabled={at === 0}
                    onPress={() => state.move(role.id, ids[at - 1])}
                  />
                  <IconButton
                    icon="chevron"
                    label={t('EditHome_Down', role.name)}
                    disabled={at === ids.length - 1}
                    onPress={() => state.move(role.id, ids[at + 1])}
                  />
                </View>
              )}
            </View>
          );
        })}
      </View>
    </>
  );
}

function RoleWords({ role, inTheWay }: { role: RoleRow; inTheWay: boolean }) {
  const t = useText();
  const roleName = useRoleName();
  const hint = role.lock
    ? t(`Role_Lock_${role.lock}`)
    : role.people.length > 0 && t.count('Role_PeopleCount', role.people.length);
  return (
    <>
      <RoleDot color={role.color} size={12} />
      <View style={{ flex: 1, gap: 2, paddingVertical: 8 }}>
        <Txt bold lines={1} tone={inTheWay ? 'warn' : 'text'}>
          {roleName(role)}
        </Txt>
        {role.hoisted && <Badge tone="info">{t('Role_Order_Group')}</Badge>}
        {hint && (
          <Txt size="caption" tone="subtle">
            {hint}
          </Txt>
        )}
      </View>
    </>
  );
}

function Handle({
  name,
  onDrag,
  onDrop,
  onCancel,
}: {
  name: string;
  onDrag: (dy: number) => void;
  onDrop: (dy: number) => void;
  onCancel: () => void;
}) {
  const t = useText();
  const colors = useColors();
  const now = useRef({ onDrag, onDrop, onCancel });
  now.current = { onDrag, onDrop, onCancel };
  const fingers = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: () => true,
        // Otherwise the page scrolls away under the finger.
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => now.current.onDrag(0),
        onPanResponderMove: (_, { dy }) => now.current.onDrag(dy),
        onPanResponderRelease: (_, { dy }) => now.current.onDrop(dy),
        onPanResponderTerminate: () => now.current.onCancel(),
      }),
    [],
  );
  return (
    <View
      {...fingers.panHandlers}
      accessibilityLabel={t('EditHome_Drag', name)}
      style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}
    >
      <Icon name="grip" color={colors.subtle} />
    </View>
  );
}
