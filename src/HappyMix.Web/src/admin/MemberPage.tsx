import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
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
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Badge, Button, LinkButton, type Tone } from '@/components/ui';
import { Block, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { RoleChips } from '@/people/RoleChips';
import { BackLink, inputClass, Loaded, useChange } from '@/plan/parts';
import { ChoiceToggles, StopSharing, useChoices } from '@/settings/Choices';
import { useServer } from '@/shell/ServerContext';
import { Facts } from './parts';

const games: Record<StatsGame, string> = { dota2: 'Dota 2', cs2: 'CS2', lol: 'League of Legends' };
const results: Record<StatsStatus, [TextKey, Tone]> = {
  ok: ['Rec_Ok', 'good'],
  noPublicData: ['Rec_Private', 'warn'],
  noAccount: ['Rec_NoAccount', 'warn'],
  error: ['Rec_Failed', 'live'],
};
const scans: Record<InventoryStatus, [TextKey, Tone]> = {
  ok: ['Rec_Ok', 'good'],
  private: ['Rec_Private', 'warn'],
  failed: ['Rec_Failed', 'live'],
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

/** Everything kept about one member, for finding out why something doesn't show. */
export function MemberPage({ memberId }: { memberId: string }) {
  const t = useText();
  const { server, queries } = useServer();
  return (
    <>
      <BackLink href={`/app/servers/${server.id}/settings/members`}>{t('Mem_Title')}</BackLink>
      <Loaded query={useQuery(queries.memberRecord(memberId))} skeleton="mt-3 h-120">
        {(record) => <Record record={record} />}
      </Loaded>
    </>
  );
}

function Record({ record }: { record: MemberRecord }) {
  const t = useText();
  const { person } = useServer();
  const { discord, standing } = record;
  const { name, avatarUrl } = person(record.userId);
  return (
    <>
      <header className="mt-2 mb-5 flex flex-wrap items-center gap-4">
        <Avatar id={record.userId} name={name} url={avatarUrl} className="size-14" />
        <div className="min-w-0 flex-1 basis-60">
          <h1 className="text-[1.375rem]/8 font-semibold wrap-anywhere md:text-[1.75rem]/9">{name}</h1>
          <p className="flex flex-wrap items-center gap-2 text-text-muted">
            {discord.userName && <span>@{discord.userName}</span>}
            {discord.administrator && <Badge>{t('Rec_Admin')}</Badge>}
            {standing.regularSince && <Badge tone="warn">{t('Rec_Regular')}</Badge>}
            {standing.newcomer === 'pending' && <Badge tone="info">{t('Rec_Waiting')}</Badge>}
            {standing.newcomer === 'temporary' && <Badge tone="info">{t('Rec_Temporary')}</Badge>}
            {discord.timedOutUntil && <Badge tone="live">{t('Rec_TimedOut')}</Badge>}
          </p>
        </div>
        <RegularButton record={record} name={name} />
      </header>
      <p className="mb-4 max-w-prose text-small text-text-subtle">{t('Rec_Lead')}</p>
      <div className="gap-4 xl:columns-2 *:mb-4 *:break-inside-avoid">
        <Discord record={record} />
        <Shows record={record} />
        <Accounts record={record} />
        <Stats record={record} />
        <Played record={record} />
        <Groups record={record} />
        <Times record={record} />
        <Voice record={record} />
        <Property record={record} />
      </div>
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
    refresh: [['settings', 'members'], ['membership'], ['people']],
  });
  if (record.standing.newcomer === 'temporary') return null;
  return (
    <Button onClick={() => change.mutate(!regular)} busy={change.isPending}>
      {t(regular ? 'Mbr_Unmark' : 'Mbr_Mark')}
    </Button>
  );
}

const Nothing = ({ children }: { children: ReactNode }) => <p className="text-text-muted">{children}</p>;
const Rows = ({ label, children }: { label?: string; children: ReactNode }) => (
  <ul aria-label={label} className="divide-y divide-border">
    {children}
  </ul>
);
const Line = ({ title, hint, children }: { title: ReactNode; hint?: ReactNode; children?: ReactNode }) => (
  <li className="flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5">
    <span className="min-w-0 flex-1 basis-48">
      <span className="block wrap-anywhere">{title}</span>
      {hint && <span className="block text-small text-text-subtle wrap-anywhere">{hint}</span>}
    </span>
    {children}
  </li>
);
const Part = ({ title, children }: { title: string; children: ReactNode }) => (
  <div className="mt-4">
    <h3 className="mb-1 text-small font-medium text-text-subtle">{title}</h3>
    {children}
  </div>
);

function Discord({ record }: { record: MemberRecord }) {
  const t = useText();
  const { person, format } = useServer();
  const { discord } = record;
  const status = statuses[discord.status];
  return (
    <Block title="Discord">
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
          [t('Rec_RegularSince'), record.standing.regularSince && format.moment(record.standing.regularSince)],
          [t('Rec_Queued'), record.standing.queuedAt && format.moment(record.standing.queuedAt)],
          [t('Rec_NotRemoved'), record.standing.newcomerError],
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
    </Block>
  );
}

/** The roles profiles show, then the ones that only do something in Discord. */
function Roles({ memberId, roles }: { memberId: string; roles: { name: string; color: string | null }[] }) {
  const t = useText();
  const { server, queries } = useServer();
  const { data: page } = useQuery(queries.roles);
  const member = page?.people.find(({ userId }) => userId === memberId);
  const known = member && page?.roles.filter((role) => member.roles.includes(role.id));
  const list = (items: { name: string; color: string | null; look?: string | null }[]) => (
    <ul className="flex flex-wrap gap-1.5">
      <RoleChips
        roles={items.map((role, index) => ({ look: null, ...role, id: String(index), administrator: false }))}
        max={99}
      />
    </ul>
  );
  const shown = known?.filter((role) => member?.badges.includes(role.id)) ?? roles;
  const others = known?.filter((role) => !member?.badges.includes(role.id)) ?? [];
  if (!member && roles.length === 0) return null;
  return (
    <Part title={t('Rec_Roles')}>
      <div className="space-y-3">
        {shown.length > 0 && list(shown)}
        {others.length > 0 && (
          <div>
            <p className="mb-1.5 text-small text-text-subtle">{t('Rec_OtherRoles')}</p>
            {list(others)}
          </div>
        )}
        {member && (
          <LinkButton href={`/app/servers/${server.id}/roles/people?member=${memberId}`}>
            <Icon name="shield" />
            {t('Rec_ChangeRoles')}
          </LinkButton>
        )}
      </div>
    </Part>
  );
}

function Shows({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  const [asking, setAsking] = useState(false);
  const member = record.choices;
  const choices = useChoices(member);
  return (
    <Block title={t('Rec_Choices')}>
      <ChoiceToggles
        member={member}
        choices={choices}
        canChange={record.canChange}
        stopSharing={() => setAsking(true)}
      />
      <StopSharing member={member} choices={choices} open={asking} close={() => setAsking(false)} />
      <div className="mt-3 border-t border-border pt-3">
        <Facts
          facts={[
            [t('Mem_Records'), member.recorded?.name ?? t('Mem_Nothing')],
            [t('Mem_HiddenGames'), record.hiddenGames.join(', ') || '0'],
            [t('Rec_Games'), format.number(record.games)],
            [t('Rec_Matches'), format.number(record.savedMatches)],
          ]}
        />
      </div>
      {!record.canChange && <p className="mt-3 text-small text-text-subtle">{t('Mem_ViewNote')}</p>}
    </Block>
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
    <Block title={t('Rec_Accounts')}>
      {record.steam.length + record.riot.length === 0 && <Nothing>{t('Rec_NoAccounts')}</Nothing>}
      <Rows label={t('Rec_Accounts')}>
        {record.steam.map((account) => (
          <Line
            key={account.steamId}
            title={
              <a
                href={`https://steamcommunity.com/profiles/${account.steamId}`}
                target="_blank"
                rel="noreferrer"
                className="underline underline-offset-3"
              >
                Steam · {account.label || account.steamId}
              </a>
            }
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
      </Rows>
      {record.discordSteam && (
        <p className="mt-2 text-small text-text-subtle">{t('Rec_DiscordSteam', record.discordSteam)}</p>
      )}
    </Block>
  );
}

function Stats({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Block title={t('Rec_Stats')}>
      <p className="-mt-2 mb-1 text-small text-text-subtle">{t('Rec_StatsLead')}</p>
      {record.stats.length === 0 && <Nothing>{t('Rec_NoStats')}</Nothing>}
      <Rows label={t('Rec_Stats')}>
        {record.stats.map((read) => (
          <Line
            key={`${read.game}-${read.account}`}
            title={[games[read.game], read.account].filter(Boolean).join(' · ')}
            hint={
              <>
                {t('Rec_Tried', format.ago(read.triedAt))}
                {read.succeededAt && read.succeededAt !== read.triedAt && (
                  <> · {t('Rec_Worked', format.ago(read.succeededAt))}</>
                )}
                {read.reason && <span className="block">{read.reason}</span>}
              </>
            }
          >
            <Badge tone={results[read.status][1]}>{t(results[read.status][0])}</Badge>
            {read.status !== 'ok' && read.hasNumbers && <Badge>{t('Rec_OldNumbers')}</Badge>}
          </Line>
        ))}
      </Rows>
    </Block>
  );
}

function Played({ record }: { record: MemberRecord }) {
  const t = useText();
  const { format } = useServer();
  return (
    <Block title={t('Rec_Played')}>
      {record.played.length === 0 && <Nothing>{t('Rec_NotPlayed')}</Nothing>}
      <div className="max-h-80 overflow-y-auto">
        <Rows label={t('Rec_Played')}>
          {record.played.map((session) => (
            <Line
              key={`${session.game}-${session.startedAt}`}
              title={session.game}
              hint={`${format.moment(session.startedAt)} · ${session.source}`}
            >
              {session.endedAt ? (
                <span className="text-small text-text-muted">
                  {format.duration(session.startedAt, session.endedAt)}
                </span>
              ) : (
                <Badge tone="good">{t('Rec_Now')}</Badge>
              )}
            </Line>
          ))}
        </Rows>
      </div>
    </Block>
  );
}

const groupRoles: Record<string, TextKey> = {
  organizer: 'Rec_Organizer',
  member: 'Rec_Member',
  invited: 'Rec_Invited',
  asked: 'Rec_Asked',
};

function Groups({ record }: { record: MemberRecord }) {
  const t = useText();
  const { server } = useServer();
  return (
    <Block title={t('Area_Groups')}>
      {record.groups.length === 0 && <Nothing>{t('Rec_NoGroups')}</Nothing>}
      <Rows label={t('Area_Groups')}>
        {record.groups.map((group) => (
          <Line
            key={group.id}
            title={
              <AppLink href={`/app/servers/${server.id}/groups/${group.id}`} className="underline underline-offset-3">
                {group.name}
              </AppLink>
            }
            hint={[group.tellsPlay && t('Rec_Tells'), group.hearsPlay && t('Rec_Hears')].filter(Boolean).join(' · ')}
          >
            <Badge>{groupRoles[group.role] ? t(groupRoles[group.role] as TextKey) : group.role}</Badge>
          </Line>
        ))}
      </Rows>
    </Block>
  );
}

function Hours({ hours, zone }: { hours: HoursRecord[]; zone: string }) {
  const t = useText();
  const { format } = useServer();
  const days = [...Map.groupBy(hours, (item) => item.day)];
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
      {days.map(([day, items]) => (
        <div key={day} className="contents">
          <dt className="text-text-muted">{format.weekday(day)}</dt>
          <dd>
            {items
              .map((item) =>
                [
                  item.start === item.end ? t('Rec_AllDay') : `${item.start}–${item.end}`,
                  item.maybe && `(${t('Hours_Maybe')})`,
                  item.timeZone !== zone && item.timeZone,
                ]
                  .filter(Boolean)
                  .join(' '),
              )
              .join(', ')}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function Times({ record }: { record: MemberRecord }) {
  const t = useText();
  const { server, format } = useServer();
  const { availability: times } = record;
  return (
    <Block title={t('Availability')}>
      {times.weekly.length > 0 ? (
        <Hours hours={times.weekly} zone={server.timeZone} />
      ) : (
        <Nothing>{t('Rec_NoHours')}</Nothing>
      )}
      {times.dates.length > 0 && (
        <Part title={t('Rec_Dates')}>
          {times.dates.map((item) => (
            <p key={item.start}>
              {format.moment(item.start)} – {format.moment(item.end)}
              {item.maybe && ` (${t('Hours_Maybe')})`}
            </p>
          ))}
        </Part>
      )}
      <div className="mt-4 border-t border-border pt-3">
        <Facts
          facts={[
            [t('Rec_Quiet'), t('Rec_QuietCount', times.quietDays, times.quietDates)],
            [t('Rec_QuietUntil'), times.quietUntil && format.moment(times.quietUntil)],
            [t('Rec_Held'), format.number(times.held)],
          ]}
        />
      </div>
    </Block>
  );
}

function Voice({ record }: { record: MemberRecord }) {
  const t = useText();
  const { server, format } = useServer();
  const { activity, voice } = record;
  const sum = (part: typeof activity.month) =>
    part
      ? `${format.seconds(part.voiceSeconds)} · ${t('Rec_Messages', format.number(part.messages))}${
          part.mutedSeconds > 0 ? ` · ${t('Rec_Muted', format.seconds(part.mutedSeconds))}` : ''
        }`
      : t('Mem_Nothing');
  return (
    <Block title={t('Rec_Activity')}>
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
    </Block>
  );
}

const currencies: Record<InventoryCurrency, string> = { usd: 'USD $', eur: 'EUR €', uah: 'UAH ₴' };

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
    refresh: [['settings', 'members', record.userId]],
  });
  return (
    <Block title={t('Rec_Property')}>
      <p className="text-heading font-semibold tabular-nums">{t('Rec_Coins', format.number(property.coins))}</p>
      <Part title={t('Rec_Bets')}>
        {property.bets.length === 0 ? (
          <Nothing>{t('Rec_NoBets')}</Nothing>
        ) : (
          <Rows>
            {property.bets.map((bet) => (
              <Line key={`${bet.match}-${bet.at}`} title={bet.match} hint={`${bet.team} · ${format.moment(bet.at)}`}>
                <span className="tabular-nums">{format.number(bet.amount)}</span>
              </Line>
            ))}
          </Rows>
        )}
      </Part>
      <Part title={t('Rec_Inventories')}>
        {property.inventories.length === 0 ? (
          <Nothing>{t('Rec_NoInventories')}</Nothing>
        ) : (
          <Rows>
            {property.inventories.map((read) => (
              <Line
                key={`${read.steamId}-${read.game}`}
                title={`${games[read.game]} · ${t('Rec_Items', format.number(read.items))}`}
                hint={`${read.steamId} · ${t('Rec_Tried', format.ago(read.checkedAt))}`}
              >
                <Badge tone={scans[read.status][1]}>{t(scans[read.status][0])}</Badge>
              </Line>
            ))}
          </Rows>
        )}
      </Part>
      <div className="mt-3 border-t border-border pt-2">
        <Toggle
          label={t('Rec_SharesValue')}
          hint={t('Rec_SharesValueHint')}
          checked={property.sharesValue}
          disabled={!record.canChange}
          onChange={(sharesValue) => change.mutate({ ...before, sharesValue })}
        />
        <label className={cn('flex min-h-11 items-center gap-4 py-2', !record.canChange && 'opacity-45')}>
          <span className="flex-1 font-medium">{t('Rec_Currency')}</span>
          <select
            value={property.currency}
            disabled={!record.canChange}
            onChange={(event) => change.mutate({ ...before, currency: event.target.value as InventoryCurrency })}
            className={cn(inputClass, 'w-auto')}
          >
            {Object.entries(currencies).map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </Block>
  );
}
