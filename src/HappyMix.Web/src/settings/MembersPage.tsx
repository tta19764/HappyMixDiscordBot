import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type MemberChoices, type MemberChoicesList, setMemberPlay, setMemberStats } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Card } from '@/components/ui';
import { Confirm, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { BackLink, Empty, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { memberFilters, off, shows } from './members';

const problems: Record<NonNullable<MemberChoices['problem']>, TextKey> = {
  turnedOff: 'Mem_WhyOff',
  discordOff: 'Mem_WhyDiscord',
  hidden: 'Mem_WhyHidden',
  unknown: 'Mem_WhyUnknown',
};

export function MembersPage() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.memberChoices);
  return (
    <>
      <BackLink href={`/app/servers/${server.id}/settings`}>{t('Cfg_Title')}</BackLink>
      <header className="mt-2 mb-5">
        <h1 className="text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Mem_Title')}</h1>
        <p className="mt-1 max-w-prose text-text-muted">{t('Mem_Lead')}</p>
      </header>
      <Loaded query={query}>{(data) => <Members data={data} />}</Loaded>
    </>
  );
}

function Members({ data }: { data: MemberChoicesList }) {
  const t = useText();
  const { person } = useServer();
  const [filter, setFilter] = useState<(typeof memberFilters)[number]>('all');
  const [search, setSearch] = useState('');
  // Kept by id, so the sheet shows what was just saved.
  const [chosen, setChosen] = useState<string>();
  const [open, setOpen] = useState(false);
  const words = search.trim().toLowerCase();
  const shown = data.members
    .filter(
      (member) =>
        shows(member, filter) &&
        (!words || person(member.userId).name.toLowerCase().includes(words) || member.userId === words),
    )
    .sort((one, other) => person(one.userId).name.localeCompare(person(other.userId).name));
  const member = data.members.find(({ userId }) => userId === chosen);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-3">
        <Segments
          label={t('Mem_Filter')}
          value={filter}
          options={memberFilters.map((value) => ({
            value,
            label: (
              <>
                {t(`Mem_Filter_${value}`)}
                <span className="text-text-subtle">{data.members.filter((item) => shows(item, value)).length}</span>
              </>
            ),
          }))}
          onChange={setFilter}
        />
        <input
          type="search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          aria-label={t('Mem_Search')}
          placeholder={t('Mem_Search')}
          className={cn(inputClass, 'w-auto min-w-48 flex-1')}
        />
      </div>
      {!data.readsStatuses && <p className="text-small text-text-muted">{t('Mem_NoStatuses')}</p>}
      {shown.length === 0 ? (
        <Empty title={t('Mem_None')} />
      ) : (
        <Card>
          <ul className="divide-y divide-border">
            {shown.map((item) => (
              <li key={item.userId}>
                <Row
                  member={item}
                  open={() => {
                    setChosen(item.userId);
                    setOpen(true);
                  }}
                />
              </li>
            ))}
          </ul>
        </Card>
      )}
      {member && <Details member={member} canChange={data.canChange} open={open} close={() => setOpen(false)} />}
    </div>
  );
}

function Row({ member, open }: { member: MemberChoices; open: () => void }) {
  const t = useText();
  const { person } = useServer();
  const { name, avatarUrl } = person(member.userId);
  const turnedOff = off(member);
  const names: Record<(typeof turnedOff)[number], string> = {
    play: t('Mem_Play'),
    steam: 'Steam',
    discord: 'Discord',
    stats: t('Mem_Stats'),
  };
  return (
    <button
      type="button"
      onClick={open}
      className="icon-host flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-hover"
    >
      <Avatar id={member.userId} name={name} url={avatarUrl} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-small text-text-subtle">
          {member.recorded
            ? t('Mem_Plays', member.recorded.name)
            : turnedOff.length
              ? t('Mem_TurnedOff', turnedOff.map((item) => names[item]).join(', '))
              : t('Mem_AllOn')}
        </span>
      </span>
      {member.problem && <Badge tone="warn">{t('Mem_NotRecorded')}</Badge>}
      <Icon name="chevron" className="-rotate-90 text-text-subtle" />
    </button>
  );
}

function Details({
  member,
  canChange,
  open,
  close,
}: {
  member: MemberChoices;
  canChange: boolean;
  open: boolean;
  close: () => void;
}) {
  const t = useText();
  const { server, queries, person, format } = useServer();
  const [asking, setAsking] = useState(false);
  const { name } = person(member.userId);
  const path = { guildId: server.id, memberId: member.userId };
  const refresh = [['settings', 'members'], ['home']];
  const replace = (change: Partial<MemberChoices>) => (list: MemberChoicesList) => ({
    ...list,
    members: list.members.map((item) => (item.userId === member.userId ? { ...item, ...change } : item)),
  });
  type Play = Pick<MemberChoices, 'showsPlay' | 'usesSteam' | 'usesDiscord'>;
  const before: Play = { showsPlay: member.showsPlay, usesSteam: member.usesSteam, usesDiscord: member.usesDiscord };
  const sendPlay = (body: Play) => setMemberPlay({ path, body, throwOnError: true });
  const play = useChange<Play>({
    send: sendPlay,
    done: () => t('Mem_Saved', name),
    undo: () => () => sendPlay(before),
    show: (choice, set) => set(queries.memberChoices, replace(choice)),
    refresh,
  });
  const stats = useChange<boolean>({
    send: (shares) => setMemberStats({ path, body: { shares }, throwOnError: true }),
    done: () => t('Mem_Saved', name),
    show: (sharesStats, set) => set(queries.memberChoices, replace({ sharesStats })),
    refresh,
  });
  const time = (at: string) => `${format.day(at)}, ${format.time(at)}`;
  const facts: [TextKey, string][] = [
    ['Mem_DiscordShows', member.discordShows.join(', ') || t('Mem_Nothing')],
    [
      'Mem_Records',
      member.recorded
        ? t(
            'Mem_RecordsNow',
            member.recorded.name,
            [member.recorded.fromSteam && 'Steam', member.recorded.fromDiscord && 'Discord']
              .filter(Boolean)
              .join(' + '),
            time(member.recorded.since),
          )
        : t('Mem_Nothing'),
    ],
    [
      'Mem_Steam',
      member.steamAccounts === 0
        ? t('Mem_NoSteam')
        : t(member.steamVerified ? 'Mem_SteamVerified' : 'Mem_SteamPlain', member.steamAccounts),
    ],
    ['Mem_HiddenGames', String(member.hiddenGames)],
    ['Mem_Groups', t('Mem_GroupsCount', member.tellsGroups, member.hearsGroups)],
    ['Mem_Quiet', member.quietUntil ? t('Mem_QuietUntil', time(member.quietUntil)) : t('Mem_QuietNo')],
  ];
  if (asking)
    return (
      <Confirm
        open={open}
        close={() => setAsking(false)}
        title={t('Mem_StatsAsk', name)}
        action={t('Mem_StatsAction')}
        onConfirm={() => {
          setAsking(false);
          stats.mutate(false);
        }}
      >
        <p>{t('Mem_StatsBody')}</p>
      </Confirm>
    );
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={name}
      description={t(canChange ? 'Mem_OwnerNote' : 'Mem_ViewNote')}
      footer={
        <a
          href={`/settings/${server.id}/members/${member.userId}`}
          className="flex min-h-9.5 items-center gap-3 font-medium hover:underline"
        >
          <span className="flex-1">
            {t('Mem_Everything')}
            <span className="block text-small font-normal text-text-subtle">{t('Cfg_Old')}</span>
          </span>
          <Icon name="chevron" className="-rotate-90" />
        </a>
      }
    >
      {member.problem && (
        <p role="status" className="mb-3 rounded-card bg-warn-tint p-3 text-small text-warn">
          {t(problems[member.problem])}
        </p>
      )}
      <Toggle
        label={t('Mem_Play')}
        hint={t('Mem_PlayHint')}
        checked={member.showsPlay}
        disabled={!canChange}
        onChange={(showsPlay) => play.mutate({ ...before, showsPlay })}
      />
      <Toggle
        label={t('Mem_FromSteam')}
        checked={member.usesSteam}
        disabled={!canChange || !member.showsPlay}
        onChange={(usesSteam) => play.mutate({ ...before, usesSteam })}
      />
      <Toggle
        label={t('Mem_FromDiscord')}
        checked={member.usesDiscord}
        disabled={!canChange || !member.showsPlay}
        onChange={(usesDiscord) => play.mutate({ ...before, usesDiscord })}
      />
      <Toggle
        label={t('Mem_Stats')}
        checked={member.sharesStats}
        disabled={!canChange}
        onChange={(shares) => (shares ? stats.mutate(true) : setAsking(true))}
      />
      <dl className="mt-3 divide-y divide-border border-border border-t">
        {facts.map(([label, value]) => (
          <div key={label} className="py-2.5">
            <dt className="text-small text-text-subtle">{t(label)}</dt>
            <dd className="wrap-anywhere">{value}</dd>
          </div>
        ))}
      </dl>
    </Sheet>
  );
}
