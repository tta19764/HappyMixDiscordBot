import { useQuery } from '@tanstack/react-query';
import { type CSSProperties, useState } from 'react';
import type { RolesPage as Page, RoleRow } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { RoleChips, RoleDot, useRoleLook } from '@/people/RoleChips';
import { Avatars, Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Note, PageHead, Tabs } from '../parts';
import { Advice } from './Advice';
import { follows, inView, ownRoles, type RoleView, strongRights, views } from './model';
import { Order } from './OrderTab';
import { type Dialog, KindBadge, setId, useRoleName, useSetName } from './parts';
import { RoleDialogs } from './RoleDialogs';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Role_Tab_Roles'],
  ['order', 'Role_Tab_Order'],
  ['people', 'Role_Tab_People'],
  ['advice', 'Role_Tab_Advice'],
];

/** The server's Discord roles: what each one gives, who may do what, and what could be tidier. */
export function RolesPage({ tab, member }: { tab: string | undefined; member?: string }) {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.roles);
  const [tabKey] = tabs.find(([key]) => key === tab) ?? [undefined];
  const [dialog, setDialog] = useState<Dialog | undefined>(member ? { kind: 'person', userId: member } : undefined);
  const [open, setOpen] = useState(!!member);
  // Each opening starts from what is saved now.
  const [turn, setTurn] = useState(0);
  const show = (next: Dialog) => {
    setDialog(next);
    setTurn(turn + 1);
    setOpen(true);
  };
  const advice = query.data?.advice.filter((item) => !item.dismissed && item.level !== 'info').length;
  return (
    <>
      <PageHead
        title={t('Role_Title')}
        lead={t('Role_Lead')}
        aside={
          query.data?.canManage && (
            <Button variant="primary" onClick={() => show({ kind: 'edit' })}>
              <Icon name="plus" />
              {t('Role_New')}
            </Button>
          )
        }
      />
      <Tabs
        label={t('Role_Title')}
        page="roles"
        open={tabKey}
        items={tabs.map(([key, label]) => ({ key, label: t(label), ...(key === 'advice' && { count: advice }) }))}
      />
      <Loaded query={query} skeleton="h-120">
        {(page) => (
          <>
            {!page.canManage && (
              <div className="mb-4">
                <Note tone="warn">{t('Role_Block_noRight')}</Note>
              </div>
            )}
            {tabKey === 'people' ? (
              <People page={page} show={show} />
            ) : tabKey === 'advice' ? (
              <Advice page={page} show={show} />
            ) : tabKey === 'order' ? (
              <Order page={page} />
            ) : (
              <Roles page={page} show={show} />
            )}
            {dialog && (
              <RoleDialogs
                key={turn}
                page={page}
                dialog={dialog}
                open={open}
                close={() => setOpen(false)}
                show={show}
              />
            )}
          </>
        )}
      </Loaded>
    </>
  );
}

const Search = ({ label, value, onChange }: { label: string; value: string; onChange: (text: string) => void }) => (
  <input
    type="search"
    value={value}
    onChange={(event) => onChange(event.target.value)}
    aria-label={label}
    placeholder={label}
    className={cn(inputClass, 'md:ml-auto md:max-w-72')}
  />
);

const row =
  'flex w-full items-center gap-3 px-4 py-3 text-left transition-colors duration-120 hover:bg-hover max-md:px-3';

function Roles({ page, show }: { page: Page; show: (dialog: Dialog) => void }) {
  const t = useText();
  const { format } = useServer();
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
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={view}
          onChange={setView}
          options={views.map((value) => ({
            value,
            label: (
              <>
                {t(`Role_View_${value}`)}
                <span className="font-normal text-text-subtle">
                  {format.number(roles.filter((role) => inView(role, value, strong)).length)}
                </span>
              </>
            ),
          }))}
        />
        <Search label={t('Role_Find')} value={text} onChange={setText} />
      </div>
      {found.length === 0 ? (
        <Empty title={t('Role_NoneFound')} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {found.map((role) => (
              <li key={role.id}>
                <RoleLine page={page} role={role} strong={strong} onClick={() => show({ kind: 'edit', role })} />
              </li>
            ))}
          </ul>
        </Card>
      )}
    </>
  );
}

function RoleLine({
  page,
  role,
  strong,
  onClick,
}: {
  page: Page;
  role: RoleRow;
  strong: Set<string>;
  onClick: () => void;
}) {
  const t = useText();
  const roleName = useRoleName();
  const setName = useSetName();
  const dress = useRoleLook();
  const followed = page.presets.find((preset) => setId(preset) === role.set);
  const powers = role.extra.filter((right) => strong.has(right)).length;
  const facts = [
    role.kind !== 'everyone' && role.people.length > 0 && t.count('Role_PeopleCount', role.people.length),
    role.extra.includes('administrator')
      ? t('Role_AllRights')
      : role.extra.length > 0 && t.count('Role_RightsCount', role.extra.length),
    powers > 0 && !role.extra.includes('administrator') && t.count('Role_StrongCount', powers),
    followed && t('Role_IsSet', setName(followed)),
    role.kind !== 'everyone' && t(role.shown ? 'Role_IsShown' : 'Role_IsHidden'),
  ].filter(Boolean);
  return (
    <button type="button" onClick={onClick} className={row}>
      <RoleDot color={role.color} className="size-3" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cn('max-w-full truncate font-medium', dress(role.look), role.look && 'rounded-control px-2')}
            style={role.color ? ({ '--role': role.color } as CSSProperties) : undefined}
          >
            {roleName(role)}
          </span>
          {role.kind !== 'everyone' && <KindBadge role={role} />}
          {role.strays && <Badge tone="warn">{t('Role_Strays')}</Badge>}
        </span>
        <span className="block text-small text-text-subtle">{facts.join(' · ')}</span>
      </span>
      {role.kind !== 'everyone' && (
        <span className="max-md:hidden">
          <Avatars ids={role.people} max={4} />
        </span>
      )}
      <Icon name="next" className="shrink-0 text-text-subtle" />
    </button>
  );
}

function People({ page, show }: { page: Page; show: (dialog: Dialog) => void }) {
  const t = useText();
  const { person } = useServer();
  const [view, setView] = useState<'all' | 'strong'>('all');
  const [text, setText] = useState('');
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
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={view}
          onChange={setView}
          options={(['all', 'strong'] as const).map((value) => ({ value, label: t(`Role_PeopleView_${value}`) }))}
        />
        <Search label={t('Ppl_Find')} value={text} onChange={setText} />
      </div>
      {found.length === 0 ? (
        <Empty title={t('Ppl_NobodyFound')} />
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-border">
            {found.map((member) => {
              const { name, avatarUrl } = person(member.userId);
              const powers = trusted(member.rights) - base;
              const roles = member.roles.flatMap((id) => {
                const role = byId.get(id);
                return role && !follows(role) ? [{ ...role, administrator: false }] : [];
              });
              return (
                <li key={member.userId}>
                  <button type="button" onClick={() => show({ kind: 'person', userId: member.userId })} className={row}>
                    <Avatar id={member.userId} name={name} url={avatarUrl} className="size-10" />
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="max-w-full truncate font-medium">{name}</span>
                        {member.owner ? (
                          <Badge tone="info">{t('Role_Owner')}</Badge>
                        ) : member.rights.includes('administrator') ? (
                          <Badge tone="warn">{t('Right_administrator')}</Badge>
                        ) : (
                          powers > 0 && <Badge tone="warn">{t.count('Role_StrongCount', powers)}</Badge>
                        )}
                      </span>
                      {roles.length > 0 ? (
                        <ul className="mt-1 flex flex-wrap items-center gap-1.5">
                          <RoleChips roles={roles} max={5} />
                        </ul>
                      ) : (
                        <span className="block text-small text-text-subtle">{t('Role_NoRoles')}</span>
                      )}
                    </span>
                    <Icon name="next" className="shrink-0 text-text-subtle" />
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </>
  );
}
