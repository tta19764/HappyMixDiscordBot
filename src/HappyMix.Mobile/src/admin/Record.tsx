import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import {
  type HoursRecord,
  type InventoryCurrency,
  type InventoryStatus,
  type MemberRecord,
  type StatsGame,
  type StatsStatus,
  setMemberInventory,
  setRegular,
} from '@/api/generated';
import { useChange } from '../changes';
import { symbols } from '../format';
import { Select } from '../pickers';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { useColors } from '../theme';
import { Badge, Button, Facts, Picture, Section, Toggle, type Tone, Txt } from '../ui';
import { grouped } from './amount';
import { ChoiceToggles, StopSharing, useChoices } from './Choices';
import { Line } from './parts';

const games: Record<StatsGame, string> = { dota2: 'Dota 2', cs2: 'CS2', lol: 'League of Legends' };
const results: Record<StatsStatus, [TextKey, Tone]> = {
  ok: ['Rec_Ok', 'good'],
  noPublicData: ['Rec_Private', 'warn'],
  noAccount: ['Rec_NoAccount', 'warn'],
  error: ['Rec_Failed', 'bad'],
};
const scans: Record<InventoryStatus, [TextKey, Tone]> = {
  ok: ['Rec_Ok', 'good'],
  private: ['Rec_Private', 'warn'],
  failed: ['Rec_Failed', 'bad'],
};
const statuses: Record<string, TextKey> = {
  Online: 'Rec_Online',
  Idle: 'Rec_Idle',
  AFK: 'Rec_Idle',
  DoNotDisturb: 'Rec_Busy',
  Offline: 'Rec_Offline',
  Invisible: 'Rec_Offline',
};
const voiceWords: Record<string, TextKey> = {
  'self-muted': 'Rec_SelfMuted',
  'server-muted': 'Rec_ServerMuted',
  'self-deafened': 'Rec_SelfDeaf',
  'server-deafened': 'Rec_ServerDeaf',
  streaming: 'Rec_Streaming',
  video: 'Rec_Video',
};

export function Record({ record }: { record: MemberRecord }) {
  const t = useText();
  const { person } = useServer();
  const { discord, standing } = record;
  const { name, avatarUrl } = person(record.userId);
  return (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Picture id={record.userId} name={name} url={avatarUrl} size={56} />
        <View style={{ flex: 1 }}>
          <Txt size="title">{name}</Txt>
          {discord.userName && <Txt tone="muted">{`@${discord.userName}`}</Txt>}
        </View>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
        {discord.administrator && <Badge>{t('Rec_Admin')}</Badge>}
        {standing.regularSince && <Badge tone="warn">{t('Rec_Regular')}</Badge>}
        {standing.newcomer === 'pending' && <Badge tone="info">{t('Rec_Waiting')}</Badge>}
        {standing.newcomer === 'temporary' && <Badge tone="info">{t('Rec_Temporary')}</Badge>}
        {discord.timedOutUntil && <Badge tone="bad">{t('Rec_TimedOut')}</Badge>}
      </View>
      <RegularButton record={record} name={name} />
      <Txt size="small" tone="subtle">
        {t('Rec_Lead')}
      </Txt>
      <Discord record={record} />
      <Shows record={record} />
      <Accounts record={record} />
      <Stats record={record} />
      <Played record={record} />
      <Groups record={record} />
      <Times record={record} />
      <Voice record={record} />
      <Property record={record} />
    </>
  );
}

function RegularButton({ record, name }: { record: MemberRecord; name: string }) {
  const t = useText();
  const { server } = useServer();
  const regular = !!record.standing.regularSince;
  const send = (on: boolean) =>
    setRegular({ path: { guildId: server.id, memberId: record.userId }, body: { regular: on }, throwOnError: true });
  const change = useChange<boolean>({
    send,
    done: (on) => t(on ? 'Mbr_Made' : 'Mbr_Unmade', name),
    undo: (on) => () => send(!on),
    parts: [['settings', 'members'], ['membership'], ['people']],
  });
  if (record.standing.newcomer === 'temporary') return null;
  return (
    <Button busy={change.isPending} onPress={() => change.mutate(!regular)}>
      {t(regular ? 'Mbr_Unmark' : 'Mbr_Mark')}
    </Button>
  );
}

const Nothing = ({ children }: { children: string }) => <Txt tone="muted">{children}</Txt>;
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <View style={{ gap: 6 }}>
    <Txt size="small" bold tone="subtle">
      {title}
    </Txt>
    {children}
  </View>
);

function Discord({ record }: { record: MemberRecord }) {
  const t = useText();
  const { person, format } = useServer();
  const { discord, standing } = record;
  const status = statuses[discord.status];
  return (
    <Section title="Discord">
      <Facts
        facts={[
          [t('Rec_Joined'), discord.joinedAt && format.moment(discord.joinedAt)],
          [t('Rec_Created'), format.date(discord.createdAt)],
          [t('Rec_Status'), status ? t(status) : t('Rec_Unknown')],
          [t('Rec_Shows'), discord.shows.length > 0 ? discord.shows.join(', ') : t('Mem_Nothing')],
          [
            t('Rec_InVoice'),
            discord.voiceChannel &&
              [
                discord.voiceChannel,
                ...discord.voiceState.map((word) => (voiceWords[word] ? t(voiceWords[word]) : word)),
              ].join(' · '),
          ],
          [t('Rec_Boosting'), discord.boostingSince && format.date(discord.boostingSince)],
          [t('Rec_TimedOutUntil'), discord.timedOutUntil && format.moment(discord.timedOutUntil)],
          [t('Rec_Rules'), discord.pending && t('Rec_RulesNot')],
          [t('Rec_Synced'), record.syncedAt ? format.moment(record.syncedAt) : t('Rec_NeverSignedIn')],
          [t('Rec_RegularSince'), standing.regularSince && format.moment(standing.regularSince)],
          [t('Rec_Queued'), standing.queuedAt && format.moment(standing.queuedAt)],
          [t('Rec_NotRemoved'), standing.newcomerError],
          [
            t('Rec_Linked'),
            record.linkedAccounts.length > 1 &&
              record.linkedAccounts
                .map((id) => person(id).name + (id === record.keptUnder ? ` (${t('Rec_KeptUnder')})` : ''))
                .join(', '),
          ],
        ]}
      />
      <Roles memberId={record.userId} roles={discord.roles} />
    </Section>
  );
}

interface Named {
  name: string;
  color: string | null;
}

/** The roles profiles show, then the ones that only do something in Discord. */
function Roles({ memberId, roles }: { memberId: string; roles: Named[] }) {
  const t = useText();
  const { queries } = useServer();
  const { data: page } = useQuery(queries.roles);
  const member = page?.people.find(({ userId }) => userId === memberId);
  const known = member && page?.roles.filter((role) => member.roles.includes(role.id));
  const shown = known?.filter((role) => member?.badges.includes(role.id)) ?? roles;
  const others = known?.filter((role) => !member?.badges.includes(role.id)) ?? [];
  if (!member && roles.length === 0) return null;
  return (
    <Part title={t('Rec_Roles')}>
      {shown.length > 0 && <Chips roles={shown} />}
      {others.length > 0 && (
        <>
          <Txt size="small" tone="subtle">
            {t('Rec_OtherRoles')}
          </Txt>
          <Chips roles={others} />
        </>
      )}
      {member && (
        <Button icon="shield" onPress={() => router.push({ pathname: '/role-person', params: { id: memberId } })}>
          {t('Rec_ChangeRoles')}
        </Button>
      )}
    </Part>
  );
}

function Chips({ roles }: { roles: Named[] }) {
  const colors = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
      {roles.map(({ name, color }, index) => (
        <View
          // biome-ignore lint/suspicious/noArrayIndexKey: two roles may have the same name.
          key={index}
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            gap: 6,
            paddingHorizontal: 8,
            paddingVertical: 3,
            borderWidth: 1,
            borderRadius: 6,
            borderColor: colors.border,
          }}
        >
          <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: color ?? colors.subtle }} />
          <Txt size="caption">{name}</Txt>
        </View>
      ))}
    </View>
  );
}

function Shows({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  const [asking, setAsking] = useState(false);
  const member = record.choices;
  const choices = useChoices(member);
  return (
    <Section title={t('Rec_Choices')}>
      <ChoiceToggles
        member={member}
        choices={choices}
        canChange={record.canChange}
        stopSharing={() => setAsking(true)}
      />
      <StopSharing member={member} choices={choices} open={asking} close={() => setAsking(false)} />
      <Facts
        facts={[
          [t('Mem_Records'), member.recorded?.name ?? t('Mem_Nothing')],
          [t('Mem_HiddenGames'), record.hiddenGames.join(', ') || '0'],
          [t('Rec_Games'), format.number(record.games)],
          [t('Rec_Matches'), format.number(record.savedMatches)],
        ]}
      />
      {!record.canChange && (
        <Txt size="small" tone="subtle">
          {t('Mem_ViewNote')}
        </Txt>
      )}
    </Section>
  );
}

function Accounts({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  const badges = (main: boolean, shown: boolean, verified?: boolean) => (
    <>
      {main && <Badge>{t('Rec_Main')}</Badge>}
      {verified !== undefined && (
        <Badge tone={verified ? 'good' : 'warn'}>{t(verified ? 'Rec_Verified' : 'Rec_NotVerified')}</Badge>
      )}
      <Badge>{t(shown ? 'Rec_StatsShown' : 'Rec_StatsHidden')}</Badge>
    </>
  );
  return (
    <Section title={t('Rec_Accounts')}>
      {record.steam.length + record.riot.length === 0 && <Nothing>{t('Rec_NoAccounts')}</Nothing>}
      {record.steam.map((account) => (
        <Line
          key={account.steamId}
          title={`Steam · ${account.label || account.steamId}`}
          onPress={() => visit(`https://steamcommunity.com/profiles/${account.steamId}`)}
          hint={[
            t('Rec_LinkedAt', format.date(account.linkedAt)),
            account.importedAt && t('Rec_ImportedAt', format.moment(account.importedAt)),
          ]
            .filter(Boolean)
            .join(' · ')}
        >
          {badges(account.main, account.shown, account.verified)}
        </Line>
      ))}
      {record.riot.map((account) => (
        <Line
          key={account.riotId}
          title={`Riot · ${account.riotId}`}
          hint={`${account.region} · ${t('Rec_LinkedAt', format.date(account.linkedAt))}`}
        >
          {badges(account.main, account.shown)}
        </Line>
      ))}
      {record.discordSteam && (
        <Txt size="small" tone="subtle">
          {t('Rec_DiscordSteam', record.discordSteam)}
        </Txt>
      )}
    </Section>
  );
}

function Stats({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Section title={t('Rec_Stats')}>
      <Txt size="small" tone="subtle">
        {t('Rec_StatsLead')}
      </Txt>
      {record.stats.length === 0 && <Nothing>{t('Rec_NoStats')}</Nothing>}
      {record.stats.map((read) => (
        <Line
          key={`${read.game}-${read.account}`}
          title={[games[read.game], read.account].filter(Boolean).join(' · ')}
          hint={[
            [
              t('Rec_Tried', format.ago(read.triedAt)),
              read.succeededAt && read.succeededAt !== read.triedAt && t('Rec_Worked', format.ago(read.succeededAt)),
            ]
              .filter(Boolean)
              .join(' · '),
            read.reason,
          ]
            .filter(Boolean)
            .join('\n')}
        >
          <Badge tone={results[read.status][1]}>{t(results[read.status][0])}</Badge>
          {read.status !== 'ok' && read.hasNumbers && <Badge>{t('Rec_OldNumbers')}</Badge>}
        </Line>
      ))}
    </Section>
  );
}

const pageSize = 8;

function Played({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  const [count, setCount] = useState(pageSize);
  return (
    <Section title={t('Rec_Played')}>
      {record.played.length === 0 && <Nothing>{t('Rec_NotPlayed')}</Nothing>}
      {record.played.slice(0, count).map((session) => (
        <Line
          key={`${session.game}-${session.startedAt}`}
          title={session.game}
          hint={`${format.moment(session.startedAt)} · ${session.source}`}
        >
          {session.endedAt ? (
            <Txt size="small" tone="muted">
              {format.duration(session.startedAt, new Date(session.endedAt))}
            </Txt>
          ) : (
            <Badge tone="good">{t('Rec_Now')}</Badge>
          )}
        </Line>
      ))}
      {record.played.length > count && <Button onPress={() => setCount(count + 30)}>{t('Act_More')}</Button>}
    </Section>
  );
}

const groupRoles: { [role: string]: TextKey } = {
  organizer: 'Rec_Organizer',
  member: 'Rec_Member',
  invited: 'Rec_Invited',
  asked: 'Rec_Asked',
};

function Groups({ record }: { record: MemberRecord }) {
  const t = useText();
  return (
    <Section title={t('Area_Groups')}>
      {record.groups.length === 0 && <Nothing>{t('Rec_NoGroups')}</Nothing>}
      {record.groups.map((group) => (
        <Line
          key={group.id}
          title={group.name}
          onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
          hint={[group.tellsPlay && t('Rec_Tells'), group.hearsPlay && t('Rec_Hears')].filter(Boolean).join(' · ')}
        >
          <Badge>{groupRoles[group.role] ? t(groupRoles[group.role] as TextKey) : group.role}</Badge>
        </Line>
      ))}
    </Section>
  );
}

function Hours({ hours, zone }: { hours: HoursRecord[]; zone: string }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Facts
      facts={grouped(hours, (item) => item.day).map(([day, items]) => [
        format.weekdayName(day),
        items
          .map((item) =>
            [
              item.start === item.end ? t('Rec_AllDay') : `${item.start}–${item.end}`,
              item.maybe && `(${t('Hours_Maybe')})`,
              item.timeZone !== zone && item.timeZone,
            ]
              .filter(Boolean)
              .join(' '),
          )
          .join(', '),
      ])}
    />
  );
}

function Times({ record }: { record: MemberRecord }) {
  const t = useText();
  const { server, format } = useServer();
  const { availability: times } = record;
  return (
    <Section title={t('Availability')}>
      {times.weekly.length > 0 ? (
        <Hours hours={times.weekly} zone={server.timeZone} />
      ) : (
        <Nothing>{t('Rec_NoHours')}</Nothing>
      )}
      {times.dates.length > 0 && (
        <Part title={t('Rec_Dates')}>
          {times.dates.map((item) => (
            <Txt key={item.start} size="small">
              {`${format.moment(item.start)} – ${format.moment(item.end)}${item.maybe ? ` (${t('Hours_Maybe')})` : ''}`}
            </Txt>
          ))}
        </Part>
      )}
      <Facts
        facts={[
          [t('Rec_Quiet'), t('Rec_QuietCount', times.quietDays, times.quietDates)],
          [t('Rec_QuietUntil'), times.quietUntil && format.moment(times.quietUntil)],
          [t('Rec_Held'), format.number(times.held)],
        ]}
      />
    </Section>
  );
}

function Voice({ record }: { record: MemberRecord }) {
  const t = useText();
  const { server, format } = useServer();
  const { activity, voice } = record;
  const sum = (part: typeof activity.month) =>
    part
      ? [
          format.seconds(part.voiceSeconds),
          t('Rec_Messages', format.number(part.messages)),
          part.mutedSeconds > 0 && t('Rec_Muted', format.seconds(part.mutedSeconds)),
        ]
          .filter(Boolean)
          .join(' · ')
      : t('Mem_Nothing');
  return (
    <Section title={t('Rec_Activity')}>
      <Facts
        facts={[
          [t('Rec_Month'), sum(activity.month)],
          [t('Rec_AllTime'), sum(activity.allTime)],
          [t('Rec_LastSeen'), activity.lastSeen ? format.moment(activity.lastSeen) : t('Mem_Nothing')],
          [
            t('Rec_LastVoice'),
            activity.voiceFrom &&
              activity.voiceUntil &&
              `${format.moment(activity.voiceFrom)} – ${format.time(activity.voiceUntil)}`,
          ],
          [t('Rec_Habits'), t(voice.steady ? 'Rec_HabitsSteady' : 'Rec_HabitsNot', voice.days, voice.hours)],
          [
            t('Rec_Suggested'),
            voice.suggestedAt &&
              format.date(voice.suggestedAt) +
                (voice.answeredAt ? ` · ${t('Rec_Answered', format.date(voice.answeredAt))}` : ''),
          ],
        ]}
      />
      {voice.work.length > 0 && (
        <Part title={t('Rec_Work')}>
          <Hours hours={voice.work} zone={server.timeZone} />
        </Part>
      )}
    </Section>
  );
}

function Property({ record }: { record: MemberRecord }) {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const { property } = record;
  const { name } = person(record.userId);
  type Choice = Pick<typeof property, 'currency' | 'sharesValue'>;
  const before: Choice = { currency: property.currency, sharesValue: property.sharesValue };
  const send = (body: Choice) =>
    setMemberInventory({ path: { guildId: server.id, memberId: record.userId }, body, throwOnError: true });
  const change = useChange<Choice>({
    send,
    done: () => t('Mem_Saved', name),
    undo: () => () => send(before),
    show: (choice, set) =>
      set(queries.memberRecord(record.userId), (page) => ({ ...page, property: { ...page.property, ...choice } })),
    parts: [['settings', 'members', record.userId]],
  });
  return (
    <Section title={t('Rec_Property')}>
      <Txt size="heading">{t('Rec_Coins', format.number(property.coins))}</Txt>
      <Part title={t('Rec_Bets')}>
        {property.bets.length === 0 && <Nothing>{t('Rec_NoBets')}</Nothing>}
        {property.bets.map((bet) => (
          <Line key={`${bet.match}-${bet.at}`} title={bet.match} hint={`${bet.team} · ${format.moment(bet.at)}`}>
            <Txt>{format.number(bet.amount)}</Txt>
          </Line>
        ))}
      </Part>
      <Part title={t('Rec_Inventories')}>
        {property.inventories.length === 0 && <Nothing>{t('Rec_NoInventories')}</Nothing>}
        {property.inventories.map((read) => (
          <Line
            key={`${read.steamId}-${read.game}`}
            title={`${games[read.game]} · ${t('Rec_Items', format.number(read.items))}`}
            hint={`${read.steamId} · ${t('Rec_Tried', format.ago(read.checkedAt))}`}
          >
            <Badge tone={scans[read.status][1]}>{t(scans[read.status][0])}</Badge>
          </Line>
        ))}
      </Part>
      <Toggle
        label={t('Rec_SharesValue')}
        hint={t('Rec_SharesValueHint')}
        value={property.sharesValue}
        disabled={!record.canChange}
        onChange={(sharesValue) => change.mutate({ ...before, sharesValue })}
      />
      <Txt bold>{t('Rec_Currency')}</Txt>
      {record.canChange ? (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Rec_Currency')}
            value={property.currency}
            onChange={(currency) => change.mutate({ ...before, currency })}
            options={(Object.keys(symbols) as InventoryCurrency[]).map((value) => ({
              value,
              label: `${value.toUpperCase()} ${symbols[value]}`,
            }))}
          />
        </View>
      ) : (
        <Txt tone="muted">{`${property.currency.toUpperCase()} ${symbols[property.currency]}`}</Txt>
      )}
    </Section>
  );
}
