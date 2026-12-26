import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { Note } from '@/admin/parts';
import {
  linkMyDiscordSteam,
  linkMyRiot,
  linkMySteam,
  type MyGameAccounts,
  type MySteam,
  nameMySteam,
  setMyMainRiot,
  setMyMainSteam,
  unlinkMyRiot,
  unlinkMySteam,
} from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { BrandIcon } from '@/components/Logos';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, IconButton, LinkButton } from '@/components/ui';
import { ActionMenu, Confirm } from '@/groups/parts';
import { postForm } from '@/lib/postForm';
import { useText } from '@/lib/useText';
import { Field, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const refresh = [['my-games'], ['profiles'], ['cards'], ['home'], ['groups'], ['members']];

export function AccountsTab() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.myGameAccounts)} skeleton="h-120">
      {(accounts) => (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          <SteamAccounts accounts={accounts} />
          <div className="space-y-4">
            <RiotAccounts accounts={accounts} />
            <DiscordProfile accounts={accounts} />
          </div>
        </div>
      )}
    </Loaded>
  );
}

function Service({ name, lead, count, children }: { name: string; lead: string; count?: string; children: ReactNode }) {
  return (
    <Card>
      <header className="border-b border-border px-4 py-3">
        <h2 className="flex items-center gap-3 text-heading font-semibold">
          <BrandIcon of={name} />
          <span className="flex-1">{name}</span>
          {count && <span className="text-small font-normal text-text-subtle">{count}</span>}
        </h2>
        <p className="text-small text-text-muted">{lead}</p>
      </header>
      <div className="space-y-4 p-4">{children}</div>
    </Card>
  );
}

const accountRow = 'flex flex-wrap items-center gap-x-3 gap-y-2 rounded-control border border-border p-3';

function SteamAccounts({ accounts }: { accounts: MyGameAccounts }) {
  const t = useText();
  const { server, format } = useServer();
  const [profile, setProfile] = useState('');
  const [naming, setNaming] = useState<MySteam>();
  const [leaving, setLeaving] = useState<MySteam>();
  const path = { guildId: server.id };
  const signIn = `/games/${server.id}/steam/signin?app=true`;
  const link = useChange<string>({
    refresh,
    send: (input) => linkMySteam({ path, body: { profile: input }, throwOnError: true }),
    done: 'Mg_LinkedDone',
    after: () => setProfile(''),
  });
  const main = useChange<string>({
    refresh,
    send: (steamId) => setMyMainSteam({ path: { ...path, steamId }, throwOnError: true }),
    done: 'Mg_MainDone',
  });
  const unlink = useChange<string>({
    refresh,
    send: (steamId) => unlinkMySteam({ path: { ...path, steamId }, throwOnError: true }),
    done: 'Mg_Unlinked',
    after: () => setLeaving(undefined),
  });
  const several = accounts.steam.length > 1;
  return (
    <Service name="Steam" lead={t('Mg_SteamLead')} count={t('Mg_Limit', accounts.steam.length, accounts.steamLimit)}>
      {accounts.steam.length > 0 && (
        <ul className="space-y-2">
          {accounts.steam.map((account) => (
            <li key={account.id} className={accountRow}>
              <Avatar id={account.id} name={account.name} url={account.avatarUrl} />
              <span className="min-w-0 flex-1 basis-32">
                <a
                  href={account.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate font-medium hover:underline"
                >
                  {account.name}
                </a>
                <span className="block text-small text-text-subtle">
                  {[
                    account.label !== account.name && account.label,
                    account.importedAt && t('Rec_ImportedAt', format.ago(account.importedAt)),
                  ]
                    .filter(Boolean)
                    .join(' · ') || account.id}
                </span>
                <span className="mt-1 flex flex-wrap gap-1.5 empty:hidden">
                  {several && account.isMain && <Badge tone="info">{t('Rec_Main')}</Badge>}
                  {account.verified && <Badge tone="good">{t('Rec_Verified')}</Badge>}
                </span>
              </span>
              {!account.verified && (
                <LinkButton href={signIn} className="min-h-8 px-3">
                  {t('Mg_Verify')}
                </LinkButton>
              )}
              <ActionMenu
                trigger={
                  <IconButton label={`${t('Area_More')}: ${account.name}`}>
                    <Icon name="more" />
                  </IconButton>
                }
                actions={[
                  ...(account.isMain
                    ? []
                    : [{ label: t('Mg_MakeMain'), icon: 'check' as const, onSelect: () => main.mutate(account.id) }]),
                  { label: t('Mg_Rename'), icon: 'pencil', onSelect: () => setNaming(account) },
                  { label: t('Mg_Unlink'), icon: 'close', danger: true, onSelect: () => setLeaving(account) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {accounts.steam.length < accounts.steamLimit && (
        <>
          <div>
            <LinkButton
              href={signIn}
              variant={accounts.steam.length === 0 ? 'primary' : 'secondary'}
              className="w-full"
            >
              <Icon name="external" />
              {t('Mg_SignInSteam')}
            </LinkButton>
            <p className="mt-1.5 text-caption text-text-subtle">{t('Mg_SignInHint')}</p>
          </div>
          <form
            onSubmit={(event) => {
              event.preventDefault();
              if (profile.trim()) link.mutate(profile.trim());
            }}
          >
            <Field label={t('Mg_PasteSteam')} hint={t('Mg_PasteSteamHint')}>
              <span className="flex gap-2">
                <input
                  value={profile}
                  onChange={(event) => setProfile(event.target.value)}
                  maxLength={200}
                  placeholder="https://steamcommunity.com/id/…"
                  className={inputClass}
                />
                <Button type="submit" busy={link.isPending} disabled={!profile.trim()} className="shrink-0">
                  {t('Mg_LinkIt')}
                </Button>
              </span>
            </Field>
          </form>
        </>
      )}
      {naming && <Rename key={naming.id} account={naming} close={() => setNaming(undefined)} />}
      <Confirm
        open={leaving !== undefined}
        close={() => setLeaving(undefined)}
        title={t('Mg_UnlinkTitle', leaving?.name ?? '')}
        action={t('Mg_Unlink')}
        busy={unlink.isPending}
        onConfirm={() => leaving && unlink.mutate(leaving.id)}
      >
        <p>{t(several ? 'Mg_UnlinkOne' : 'Mg_UnlinkLast')}</p>
      </Confirm>
    </Service>
  );
}

function Rename({ account, close }: { account: MySteam; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [label, setLabel] = useState(account.label ?? '');
  const save = useChange({
    refresh,
    send: () => nameMySteam({ path: { guildId: server.id, steamId: account.id }, body: { label }, throwOnError: true }),
    done: 'Mg_NameDone',
    after: close,
  });
  return (
    <Sheet
      open
      onOpenChange={(next) => !next && close()}
      title={account.name}
      footer={
        <div className="flex gap-2">
          <Button variant="primary" className="flex-1" busy={save.isPending} onClick={() => save.mutate()}>
            {t('Plan_Save')}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <Field label={t('Mg_RenameLabel')} hint={t('Mg_RenameHint')}>
        <input value={label} onChange={(event) => setLabel(event.target.value)} maxLength={32} className={inputClass} />
      </Field>
    </Sheet>
  );
}

function RiotAccounts({ accounts }: { accounts: MyGameAccounts }) {
  const t = useText();
  const { server } = useServer();
  const [riotId, setRiotId] = useState('');
  const [region, setRegion] = useState(accounts.regions[0]?.code ?? '');
  const [leaving, setLeaving] = useState<MyGameAccounts['riot'][number]>();
  const path = { guildId: server.id };
  const link = useChange({
    refresh,
    send: () => linkMyRiot({ path, body: { riotId: riotId.trim(), region }, throwOnError: true }),
    done: 'Mg_LinkedDone',
    after: () => setRiotId(''),
  });
  const main = useChange<string>({
    refresh,
    send: (id) => setMyMainRiot({ path: { ...path, riotId: id }, throwOnError: true }),
    done: 'Mg_MainDone',
  });
  const unlink = useChange<string>({
    refresh,
    send: (id) => unlinkMyRiot({ path: { ...path, riotId: id }, throwOnError: true }),
    done: 'Mg_Unlinked',
    after: () => setLeaving(undefined),
  });
  return (
    <Service name="Riot Games" lead={t('Mg_RiotLead')} count={t('Mg_Limit', accounts.riot.length, accounts.riotLimit)}>
      {accounts.riot.length > 0 && (
        <ul className="space-y-2">
          {accounts.riot.map((account) => (
            <li key={account.id} className={accountRow}>
              <span className="min-w-0 flex-1 basis-32">
                <span className="block truncate font-medium">{account.name}</span>
                <span className="block text-small text-text-subtle">{account.region}</span>
              </span>
              {accounts.riot.length > 1 && account.isMain && <Badge tone="info">{t('Rec_Main')}</Badge>}
              <ActionMenu
                trigger={
                  <IconButton label={`${t('Area_More')}: ${account.name}`}>
                    <Icon name="more" />
                  </IconButton>
                }
                actions={[
                  ...(account.isMain
                    ? []
                    : [{ label: t('Mg_MakeMain'), icon: 'check' as const, onSelect: () => main.mutate(account.id) }]),
                  { label: t('Mg_Unlink'), icon: 'close', danger: true, onSelect: () => setLeaving(account) },
                ]}
              />
            </li>
          ))}
        </ul>
      )}
      {!accounts.riotEnabled ? (
        <Note>{t('Mg_RiotOff')}</Note>
      ) : (
        accounts.riot.length < accounts.riotLimit && (
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (riotId.trim()) link.mutate();
            }}
          >
            <div className="grid grid-cols-[minmax(0,1fr)_7rem] gap-2">
              <Field label={t('Mg_RiotId')}>
                <input
                  value={riotId}
                  onChange={(event) => setRiotId(event.target.value)}
                  maxLength={40}
                  placeholder="Faker#KR1"
                  className={inputClass}
                />
              </Field>
              <Field label={t('Mg_RiotRegion')}>
                <select value={region} onChange={(event) => setRegion(event.target.value)} className={inputClass}>
                  {accounts.regions.map(({ code, name }) => (
                    <option key={code} value={code}>
                      {name}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
            <p className="text-caption text-text-subtle">{t('Mg_RiotIdHint')}</p>
            <Button type="submit" className="w-full" busy={link.isPending} disabled={!riotId.trim()}>
              <Icon name="plus" />
              {t('Mg_AddAccount')}
            </Button>
          </form>
        )
      )}
      <Confirm
        open={leaving !== undefined}
        close={() => setLeaving(undefined)}
        title={t('Mg_UnlinkTitle', leaving?.name ?? '')}
        action={t('Mg_Unlink')}
        busy={unlink.isPending}
        onConfirm={() => leaving && unlink.mutate(leaving.id)}
      >
        <p>{t('Mg_UnlinkOne')}</p>
      </Confirm>
    </Service>
  );
}

function DiscordProfile({ accounts: { discord, steam, steamLimit } }: { accounts: MyGameAccounts }) {
  const t = useText();
  const { server, session, format } = useServer();
  const link = useChange({
    refresh,
    send: () => linkMyDiscordSteam({ path: { guildId: server.id }, throwOnError: true }),
    done: 'Mg_LinkedDone',
  });
  return (
    <Service name="Discord" lead={t('Mg_DiscordLead')}>
      {discord.steamName ? (
        <div className={accountRow}>
          <span className="min-w-0 flex-1 basis-40 wrap-anywhere">{t('Mg_FromDiscord', discord.steamName)}</span>
          {discord.steamLinked ? (
            <Badge tone="good">{t('Mg_FromDiscordLinked')}</Badge>
          ) : (
            <Button busy={link.isPending} disabled={steam.length >= steamLimit} onClick={() => link.mutate()}>
              {t('Mg_LinkIt')}
            </Button>
          )}
        </div>
      ) : (
        <p className="text-text-muted">{t(discord.checked ? 'Mg_DiscordNone' : 'Mg_DiscordUnknown')}</p>
      )}
      <div>
        <Button
          className="w-full"
          onClick={() => postForm('/account/sync', session.csrfToken, { returnUrl: window.location.pathname })}
        >
          <Icon name="refresh" />
          {t('Mg_DiscordSync')}
        </Button>
        <p className="mt-1.5 text-caption text-text-subtle">
          {t('Mg_DiscordSyncHint')}
          {discord.syncedAt && <> {t('Mg_DiscordSynced', format.ago(discord.syncedAt))}.</>}
        </p>
      </div>
    </Service>
  );
}
