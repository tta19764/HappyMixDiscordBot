import { useQuery } from '@tanstack/react-query';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  linkMyDiscordSteam,
  linkMyRiot,
  linkMySteam,
  type MyGameAccounts,
  type MyRiot,
  type MySteam,
  nameMySteam,
  setMyMainRiot,
  setMyMainSteam,
  unlinkMyRiot,
  unlinkMySteam,
} from '@/api/generated';
import { useChange } from '../changes';
import { brandIcon } from '../logos';
import { Select } from '../pickers';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useSettings } from '../session';
import { Badge, Button, Confirm, Input, Loaded, Menu, Picture, Section, Sheet, SiteButton, Txt } from '../ui';

const parts = [['my-games'], ['profiles'], ['cards'], ['home'], ['groups'], ['members']];

/** Steam and Riot accounts, and what Discord knows. */
export function GameAccounts() {
  const { queries } = useServer();
  const query = useQuery(queries.myGameAccounts);
  return (
    <Loaded query={query}>
      {(accounts) => (
        <>
          <Steam accounts={accounts} refresh={query.refetch} />
          <Riot accounts={accounts} />
          <Discord accounts={accounts} />
        </>
      )}
    </Loaded>
  );
}

function Steam({ accounts, refresh }: { accounts: MyGameAccounts; refresh: () => Promise<unknown> }) {
  const t = useText();
  const { site } = useSettings();
  const { server, format } = useServer();
  const [profile, setProfile] = useState('');
  const [naming, setNaming] = useState<MySteam>();
  const [leaving, setLeaving] = useState<MySteam>();
  const path = { guildId: server.id };
  // Steam's own page sends people back to the site, so this runs in the browser; the list is read again after it.
  const signIn = () => void openBrowserAsync(`${site}/games/${server.id}/steam/signin?app=true`).then(refresh);
  const link = useChange<string>({
    parts,
    send: (input) => linkMySteam({ path, body: { profile: input }, throwOnError: true }),
    done: () => t('Mg_LinkedDone'),
    after: () => setProfile(''),
  });
  const main = useChange<string>({
    parts,
    send: (steamId) => setMyMainSteam({ path: { ...path, steamId }, throwOnError: true }),
    done: () => t('Mg_MainDone'),
  });
  const unlink = useChange<string>({
    parts,
    send: (steamId) => unlinkMySteam({ path: { ...path, steamId }, throwOnError: true }),
    done: () => t('Mg_Unlinked'),
    after: () => setLeaving(undefined),
  });
  const several = accounts.steam.length > 1;
  return (
    <Section
      title="Steam"
      icon={brandIcon('steam')}
      aside={<Badge>{t('Mg_Limit', accounts.steam.length, accounts.steamLimit)}</Badge>}
    >
      <Txt size="small" tone="muted">
        {t('Mg_SteamLead')}
      </Txt>
      {accounts.steam.map((account) => (
        <View key={account.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <Picture id={account.id} name={account.name} url={account.avatarUrl} size={40} />
          <Pressable accessibilityRole="link" onPress={() => visit(account.url)} style={{ flex: 1, gap: 4 }}>
            <Txt lines={1} bold>
              {account.name}
            </Txt>
            <Txt size="small" tone="subtle">
              {[
                account.label !== account.name && account.label,
                account.importedAt && t('Rec_ImportedAt', format.ago(account.importedAt)),
              ]
                .filter(Boolean)
                .join(' · ') || account.id}
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
              {several && account.isMain && <Badge tone="info">{t('Rec_Main')}</Badge>}
              <Badge tone={account.verified ? 'good' : 'warn'}>
                {t(account.verified ? 'Rec_Verified' : 'Rec_NotVerified')}
              </Badge>
            </View>
          </Pressable>
          <Menu
            label={account.name}
            actions={[
              ...(account.verified ? [] : [{ label: t('Mg_Verify'), icon: 'external' as const, onPress: signIn }]),
              ...(account.isMain
                ? []
                : [{ label: t('Mg_MakeMain'), icon: 'check' as const, onPress: () => main.mutate(account.id) }]),
              { label: t('Mg_Rename'), icon: 'pencil', onPress: () => setNaming(account) },
              { label: t('Mg_Unlink'), icon: 'close', danger: true, onPress: () => setLeaving(account) },
            ]}
          />
        </View>
      ))}
      {accounts.steam.length < accounts.steamLimit && (
        <>
          <Button icon="external" kind={accounts.steam.length === 0 ? 'primary' : 'plain'} onPress={signIn}>
            {t('Mg_SignInSteam')}
          </Button>
          <Txt size="caption" tone="subtle">
            {t('Mg_SignInHint')}
          </Txt>
          <Input
            label={t('Mg_PasteSteam')}
            hint={t('Mg_PasteSteamHint')}
            value={profile}
            onChangeText={setProfile}
            maxLength={200}
            autoCapitalize="none"
            inputMode="url"
            placeholder="https://steamcommunity.com/id/…"
          />
          <Button busy={link.isPending} disabled={!profile.trim()} onPress={() => link.mutate(profile.trim())}>
            {t('Mg_LinkIt')}
          </Button>
        </>
      )}
      {naming && <Rename key={naming.id} account={naming} close={() => setNaming(undefined)} />}
      <Confirm
        open={leaving !== undefined}
        close={() => setLeaving(undefined)}
        title={t('Mg_UnlinkTitle', leaving?.name ?? '')}
        body={t(several ? 'Mg_UnlinkOne' : 'Mg_UnlinkLast')}
        action={t('Mg_Unlink')}
        busy={unlink.isPending}
        onConfirm={() => leaving && unlink.mutate(leaving.id)}
      />
    </Section>
  );
}

function Rename({ account, close }: { account: MySteam; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const [label, setLabel] = useState(account.label ?? '');
  const save = useChange({
    parts,
    send: () => nameMySteam({ path: { guildId: server.id, steamId: account.id }, body: { label }, throwOnError: true }),
    done: () => t('Mg_NameDone'),
    after: close,
  });
  return (
    <Sheet open close={close} title={account.name}>
      <Input
        label={t('Mg_RenameLabel')}
        hint={t('Mg_RenameHint')}
        value={label}
        onChangeText={setLabel}
        maxLength={32}
      />
      <Button kind="primary" busy={save.isPending} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}

function Riot({ accounts }: { accounts: MyGameAccounts }) {
  const t = useText();
  const { server } = useServer();
  const [riotId, setRiotId] = useState('');
  const [region, setRegion] = useState(accounts.regions[0]?.code ?? '');
  const [leaving, setLeaving] = useState<MyRiot>();
  const path = { guildId: server.id };
  const link = useChange({
    parts,
    send: () => linkMyRiot({ path, body: { riotId: riotId.trim(), region }, throwOnError: true }),
    done: () => t('Mg_LinkedDone'),
    after: () => setRiotId(''),
  });
  const main = useChange<string>({
    parts,
    send: (id) => setMyMainRiot({ path: { ...path, riotId: id }, throwOnError: true }),
    done: () => t('Mg_MainDone'),
  });
  const unlink = useChange<string>({
    parts,
    send: (id) => unlinkMyRiot({ path: { ...path, riotId: id }, throwOnError: true }),
    done: () => t('Mg_Unlinked'),
    after: () => setLeaving(undefined),
  });
  return (
    <Section title="Riot Games" aside={<Badge>{t('Mg_Limit', accounts.riot.length, accounts.riotLimit)}</Badge>}>
      <Txt size="small" tone="muted">
        {t('Mg_RiotLead')}
      </Txt>
      {accounts.riot.map((account) => (
        <View key={account.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
          <View style={{ flex: 1 }}>
            <Txt bold>{account.name}</Txt>
            <Txt size="small" tone="subtle">
              {account.region}
            </Txt>
          </View>
          {accounts.riot.length > 1 && account.isMain && <Badge tone="info">{t('Rec_Main')}</Badge>}
          <Menu
            label={account.name}
            actions={[
              ...(account.isMain
                ? []
                : [{ label: t('Mg_MakeMain'), icon: 'check' as const, onPress: () => main.mutate(account.id) }]),
              { label: t('Mg_Unlink'), icon: 'close', danger: true, onPress: () => setLeaving(account) },
            ]}
          />
        </View>
      ))}
      {!accounts.riotEnabled && <Txt tone="muted">{t('Mg_RiotOff')}</Txt>}
      {accounts.riotEnabled && accounts.riot.length < accounts.riotLimit && (
        <>
          <Input
            label={t('Mg_RiotId')}
            hint={t('Mg_RiotIdHint')}
            value={riotId}
            onChangeText={setRiotId}
            maxLength={40}
            autoCapitalize="none"
            placeholder="Faker#KR1"
          />
          <View style={{ flexDirection: 'row' }}>
            <Select
              label={t('Mg_RiotRegion')}
              value={region}
              onChange={setRegion}
              options={accounts.regions.map(({ code, name }) => ({ value: code, label: name }))}
            />
          </View>
          <Button icon="plus" busy={link.isPending} disabled={!riotId.trim()} onPress={() => link.mutate()}>
            {t('Mg_AddAccount')}
          </Button>
        </>
      )}
      <Confirm
        open={leaving !== undefined}
        close={() => setLeaving(undefined)}
        title={t('Mg_UnlinkTitle', leaving?.name ?? '')}
        body={t('Mg_UnlinkOne')}
        action={t('Mg_Unlink')}
        busy={unlink.isPending}
        onConfirm={() => leaving && unlink.mutate(leaving.id)}
      />
    </Section>
  );
}

function Discord({ accounts: { discord, steam, steamLimit } }: { accounts: MyGameAccounts }) {
  const t = useText();
  const { server, format } = useServer();
  const link = useChange({
    parts,
    send: () => linkMyDiscordSteam({ path: { guildId: server.id }, throwOnError: true }),
    done: () => t('Mg_LinkedDone'),
  });
  return (
    <Section title="Discord" icon={brandIcon('discord')}>
      <Txt size="small" tone="muted">
        {t('Mg_DiscordLead')}
      </Txt>
      {discord.steamName ? (
        <>
          <Txt>{t('Mg_FromDiscord', discord.steamName)}</Txt>
          {discord.steamLinked ? (
            <Badge tone="good">{t('Mg_FromDiscordLinked')}</Badge>
          ) : (
            <Button busy={link.isPending} disabled={steam.length >= steamLimit} onPress={() => link.mutate()}>
              {t('Mg_LinkIt')}
            </Button>
          )}
        </>
      ) : (
        <Txt tone="muted">{t(discord.checked ? 'Mg_DiscordNone' : 'Mg_DiscordUnknown')}</Txt>
      )}
      {/* Discord asks again whether HappyMix may read the profile, which only a browser can show. */}
      <SiteButton path="my-games/accounts">{t('Mg_DiscordSync')}</SiteButton>
      <Txt size="caption" tone="subtle">
        {`${t('Mg_DiscordSyncHint')}${discord.syncedAt ? ` ${t('Mg_DiscordSynced', format.ago(discord.syncedAt))}.` : ''}`}
      </Txt>
    </Section>
  );
}
