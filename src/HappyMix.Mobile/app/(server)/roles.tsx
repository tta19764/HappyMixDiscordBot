import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { follows, inView, ownRoles, type RoleView, strongRights, views } from '@/admin/roles/model';
import type { RolesPage as Page, RoleRow } from '@/api/generated';
import { Advice } from '../../src/roles/Advice';
import { Order, OrderBar, useRoleOrder } from '../../src/roles/Order';
import { KindBadge, Note, RoleChip, RoleDot, setId, useRoleName, useSetName } from '../../src/roles/parts';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  Avatars,
  BackButton,
  Badge,
  Button,
  Empty,
  Icon,
  Input,
  Loaded,
  Picture,
  Rows,
  Screen,
  Segments,
  Txt,
} from '../../src/ui';

const tabs = {
  roles: 'Role_Tab_Roles',
  order: 'Role_Tab_Order',
  people: 'Role_Tab_People',
  advice: 'Role_Tab_Advice',
} as const;
type Tab = keyof typeof tabs;

/** The server's Discord roles: what each one gives, who may do what, and what could be tidier. */
export default function Roles() {
  const t = useText();
  const { queries } = useServer();
  const { tab: asked = '' } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(asked in tabs ? (asked as Tab) : 'roles');
  const query = useQuery(queries.roles);
  const order = useRoleOrder(query.data);
  const advice = query.data?.advice.filter((item) => !item.dismissed && item.level !== 'info').length;
  return (
    <Screen onRefresh={query.refetch} footer={tab === 'order' && order.draft && <OrderBar state={order} />}>
      <BackButton to="/more" />
      <Txt size="title">{t('Role_Title')}</Txt>
      <Txt tone="muted">{t('Role_Lead')}</Txt>
      {query.data?.canManage && (
        <Button kind="primary" icon="plus" onPress={() => router.push('/role')}>
          {t('Role_New')}
        </Button>
      )}
      <Segments
        value={tab}
        onChange={setTab}
        options={(Object.keys(tabs) as Tab[]).map((value) => ({
          value,
          label: `${t(tabs[value])}${value === 'advice' && advice ? ` (${advice})` : ''}`,
        }))}
      />
      <Loaded query={query}>
        {(page) => (
          <>
            {!page.canManage && <Note tone="warn" text={t('Role_Block_noRight')} />}
            {tab === 'people' ? (
              <People page={page} />
            ) : tab === 'advice' ? (
              <Advice page={page} />
            ) : tab === 'order' ? (
              <Order page={page} state={order} />
            ) : (
              <All page={page} />
            )}
          </>
        )}
      </Loaded>
    </Screen>
  );
}

const line = { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 } as const;

function All({ page }: { page: Page }) {
  const t = useText();
  const roleName = useRoleName();
  const [view, setView] = useState<RoleView>('all');
  const [text, setText] = useState('');
  const strong = strongRights(page);
  const roles = ownRoles(page);
  const search = text.trim().toLocaleLowerCase();
  const found = (view === 'all' ? page.roles : roles).filter(
    (role) => inView(role, view, strong) && roleName(role).toLocaleLowerCase().includes(search),
  );
  return (
    <>
      <Segments
        value={view}
        onChange={setView}
        options={views.map((value) => ({
          value,
          label: `${t(`Role_View_${value}`)} ${roles.filter((role) => inView(role, value, strong)).length}`,
        }))}
      />
      <Input label={t('Role_Find')} value={text} onChangeText={setText} />
      {found.length === 0 ? (
        <Empty title={t('Role_NoneFound')} />
      ) : (
        <Rows>
          {found.map((role) => (
            <RoleLine key={role.id} page={page} role={role} strong={strong} />
          ))}
        </Rows>
      )}
    </>
  );
}

function RoleLine({ page, role, strong }: { page: Page; role: RoleRow; strong: Set<string> }) {
  const t = useText();
  const colors = useColors();
  const roleName = useRoleName();
  const setName = useSetName();
  const everyone = role.kind === 'everyone';
  const followed = page.presets.find((preset) => setId(preset) === role.set);
  const powers = role.extra.filter((right) => strong.has(right)).length;
  const facts = [
    !everyone && role.people.length > 0 && t.count('Role_PeopleCount', role.people.length),
    role.extra.includes('administrator')
      ? t('Role_AllRights')
      : role.extra.length > 0 && t.count('Role_RightsCount', role.extra.length),
    powers > 0 && !role.extra.includes('administrator') && t.count('Role_StrongCount', powers),
    followed && t('Role_IsSet', setName(followed)),
    !everyone && t(role.shown ? 'Role_IsShown' : 'Role_IsHidden'),
  ].filter(Boolean);
  return (
    <Pressable
      accessibilityRole="button"
      onPress={() => router.push({ pathname: '/role', params: { id: role.id } })}
      style={line}
    >
      <RoleDot color={role.color} size={12} />
      <View style={{ flex: 1, gap: 4 }}>
        {role.look ? (
          <RoleChip name={role.name} color={role.color} look={role.look} />
        ) : (
          <Txt bold lines={1}>
            {roleName(role)}
          </Txt>
        )}
        {(!everyone || role.strays) && (
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
            {!everyone && <KindBadge role={role} />}
            {role.strays && <Badge tone="warn">{t('Role_Strays')}</Badge>}
          </View>
        )}
        <Txt size="small" tone="subtle">
          {facts.join(' · ')}
        </Txt>
      </View>
      {!everyone && <Avatars ids={role.people} most={3} />}
      <Icon name="next" size={18} color={colors.subtle} />
    </Pressable>
  );
}

const most = 5;
const step = 40;

function People({ page }: { page: Page }) {
  const t = useText();
  const colors = useColors();
  const { person } = useServer();
  const [view, setView] = useState<'all' | 'strong'>('all');
  const [text, setText] = useState('');
  const [shown, setShown] = useState(step);
  const strong = strongRights(page);
  const byId = new Map(page.roles.map((role) => [role.id, role]));
  const trusted = (rights: string[]) => rights.filter((right) => strong.has(right)).length;
  const base = trusted(byId.get(page.everyoneId)?.rights ?? []);
  const search = text.trim().toLocaleLowerCase();
  const found = page.people.filter(
    ({ userId, rights }) =>
      person(userId).name.toLocaleLowerCase().includes(search) && (view === 'all' || trusted(rights) > base),
  );
  return (
    <>
      <Segments
        value={view}
        onChange={setView}
        options={(['all', 'strong'] as const).map((value) => ({ value, label: t(`Role_PeopleView_${value}`) }))}
      />
      <Input label={t('Ppl_Find')} value={text} onChangeText={setText} />
      {found.length === 0 ? (
        <Empty title={t('Ppl_NobodyFound')} />
      ) : (
        <Rows>
          {found.slice(0, shown).map((member) => {
            const { name, avatarUrl } = person(member.userId);
            const powers = trusted(member.rights) - base;
            const roles = member.roles.flatMap((id) => {
              const role = byId.get(id);
              return role && !follows(role) ? [role] : [];
            });
            const chips = roles.length === most + 1 ? roles : roles.slice(0, most);
            return (
              <Pressable
                key={member.userId}
                accessibilityRole="button"
                onPress={() => router.push({ pathname: '/role-person', params: { id: member.userId } })}
                style={line}
              >
                <Picture id={member.userId} name={name} url={avatarUrl} size={40} />
                <View style={{ flex: 1, gap: 6 }}>
                  <Txt bold lines={1}>
                    {name}
                  </Txt>
                  {member.owner ? (
                    <Badge tone="info">{t('Role_Owner')}</Badge>
                  ) : member.rights.includes('administrator') ? (
                    <Badge tone="warn">{t('Right_administrator')}</Badge>
                  ) : (
                    powers > 0 && <Badge tone="warn">{t.count('Role_StrongCount', powers)}</Badge>
                  )}
                  {roles.length > 0 ? (
                    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                      {chips.map((role) => (
                        <RoleChip key={role.id} name={role.name} color={role.color} look={role.look} />
                      ))}
                      {roles.length > chips.length && (
                        <Txt size="caption" tone="subtle">
                          {`+${roles.length - chips.length}`}
                        </Txt>
                      )}
                    </View>
                  ) : (
                    <Txt size="small" tone="subtle">
                      {t('Role_NoRoles')}
                    </Txt>
                  )}
                </View>
                <Icon name="next" size={18} color={colors.subtle} />
              </Pressable>
            );
          })}
        </Rows>
      )}
      {found.length > shown && (
        <Button kind="quiet" onPress={() => setShown(shown + step)}>
          {`+${found.length - shown}`}
        </Button>
      )}
    </>
  );
}
