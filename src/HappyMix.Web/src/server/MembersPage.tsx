import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { PageHead, Tabs } from '@/admin/parts';
import type { MembersGame, PresenceState, ServerMember, ServerMembers } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { RankPicture, RiotNotice, rankPictures } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import { rankName } from '@/components/rankName';
import { Badge, Card, LinkButton } from '@/components/ui';
import { GamePicture } from '@/games/GamePicture';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { CardEffect } from '@/looks/Dressed';
import { PersonName } from '@/looks/PersonName';
import { Backdrop, overPicture } from '@/people/Backdrop';
import { birthdayDate, InDays } from '@/people/Birthday';
import { Badges, NowLines } from '@/people/CardView';
import { profileHref } from '@/people/card';
import { PersonButton } from '@/people/PersonCard';
import { Everyone as WhoIsFree } from '@/plan/Everyone';
import { Empty, inputClass, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { fits, type MemberView, offered } from './members';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Ppl_Everyone'],
  ['availability', 'Availability'],
  ['games', 'Ppl_Games'],
  ['birthdays', 'Ppl_Birthdays'],
];

/** Everyone on the server: what they do now, when they are free, what they want to play and whose birthday comes next. */
export function MembersPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  return (
    <>
      <PageHead title={t('Members_Title')} lead={t('Ppl_Lead')} />
      <Tabs
        label={t('Members_Title')}
        page="people"
        open={open}
        items={tabs.map(([key, label]) => ({ key, label: t(label) }))}
      />
      {open === 'availability' ? (
        <WhoIsFree />
      ) : open === 'games' ? (
        <Games />
      ) : open === 'birthdays' ? (
        <Birthdays />
      ) : (
        <Everyone />
      )}
    </>
  );
}

function Search({ value, onChange, label }: { value: string; onChange: (text: string) => void; label: string }) {
  return (
    <input
      type="search"
      value={value}
      onChange={(event) => onChange(event.target.value)}
      aria-label={label}
      placeholder={label}
      className={cn(inputClass, 'md:ml-auto md:max-w-72')}
    />
  );
}

const grid = 'grid grid-cols-1 gap-3 md:grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] md:gap-4';

function Everyone() {
  const { queries } = useServer();
  return (
    <Loaded query={useQuery(queries.members)} skeleton="h-120">
      {(page) => <MemberList page={page} />}
    </Loaded>
  );
}

function MemberList({ page }: { page: ServerMembers }) {
  const t = useText();
  const { person, format } = useServer();
  const [view, setView] = useState<MemberView>('all');
  const [text, setText] = useState('');
  const search = text.trim().toLocaleLowerCase();
  const found = page.members.filter(
    (member) => fits(member, view) && person(member.userId).name.toLocaleLowerCase().includes(search),
  );
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={view}
          onChange={setView}
          options={offered(page.members, page.readsPresence, view).map(({ view: value, count }) => ({
            value,
            label: (
              <>
                {t(`Ppl_Show_${value}`)}
                <span className="font-normal text-text-subtle">{format.number(count)}</span>
              </>
            ),
          }))}
        />
        <Search value={text} onChange={setText} label={t('Ppl_Find')} />
      </div>
      {found.length === 0 ? (
        <Empty title={t('Ppl_NobodyFound')} />
      ) : (
        <ul className={grid}>
          {found.map((member) => (
            <li key={member.userId} className="flex min-w-0">
              <MemberTile member={member} presence={page.readsPresence} days={page.days} />
            </li>
          ))}
        </ul>
      )}
      {found.some((member) => rankPictures('lol', member).length > 0) && <RiotNotice />}
    </>
  );
}

const dots: Record<PresenceState, string> = {
  online: 'bg-mint',
  away: 'bg-c-amber',
  busy: 'bg-danger',
  offline: 'bg-border-strong',
};

function MemberTile({ member, presence, days }: { member: ServerMember; presence: boolean; days: number }) {
  const t = useText();
  const { session, person, format } = useServer();
  const { favorite, voiceSeconds, messages } = member;
  const ranks = (['dota', 'cs2', 'lol'] as const).filter((game) => rankPictures(game, member).length > 0);
  const active = [
    voiceSeconds >= 60 && t('Ppl_VoiceTime', format.played(voiceSeconds / 60)),
    messages > 0 && t.count('Ppl_Messages', messages),
  ].filter(Boolean);
  const { name, avatarUrl } = person(member.userId);
  return (
    <PersonButton
      id={member.userId}
      className="relative isolate flex w-full flex-col gap-3 overflow-hidden rounded-card border border-border bg-surface p-4 pt-0 transition-colors duration-120 hover:border-border-hover hover:bg-hover"
      style={overPicture(member)}
    >
      <CardEffect id={member.userId} />
      <span className="-mx-4 -mb-3 flex flex-col">
        <Backdrop card={member} plain="h-16" tall="h-16" low="4rem" />
      </span>
      <span className="flex w-full items-center gap-3">
        <span className="relative -mt-5 flex shrink-0 self-start">
          <Avatar id={member.userId} name={name} url={avatarUrl} className="size-14" />
          {presence && (
            <span
              aria-hidden="true"
              className={cn('absolute right-0 bottom-0 size-3 rounded-full ring-2 ring-surface', dots[member.presence])}
            />
          )}
        </span>
        <span className="min-w-0 flex-1 pt-3">
          <PersonName id={member.userId} className="font-medium">
            {member.userId === session.userId && <span className="text-text-subtle">({t('Plan_You')})</span>}
          </PersonName>
          {presence && (
            <span className="block text-small text-text-subtle">{t(`Ppl_Presence_${member.presence}`)}</span>
          )}
        </span>
      </span>
      <Badges card={member} roles={3} />
      {member.game || member.voice ? (
        <NowLines card={member} />
      ) : (
        <span className="text-small text-text-subtle">{t('Ppl_NeverInVoice')}</span>
      )}
      {favorite && (
        <span className="flex w-full items-center gap-3 rounded-control bg-surface-2 p-2">
          <GamePicture url={favorite.imageUrl} className="w-24 rounded-control bg-surface" />
          <span className="min-w-0 flex-1">
            <span className="block text-caption text-text-subtle">{t('Ppl_MostPlayed')}</span>
            <span className="block truncate text-small font-medium">{favorite.name}</span>
            <span className="block text-caption text-text-muted">{format.played(favorite.seconds / 60)}</span>
          </span>
        </span>
      )}
      {ranks.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-2 text-small">
          {ranks.map((game) => (
            <li key={game} className="flex items-center gap-2">
              <RankPicture pictures={rankPictures(game, member)} className="size-7" />
              <span>
                <span className="sr-only">{t(`Item_${game}` as TextKey)}: </span>
                {rankName(t, format, game, member)}
              </span>
            </li>
          ))}
        </ul>
      )}
      <span className="mt-auto w-full border-t border-border pt-3 text-caption text-text-subtle">
        {active.length > 0 ? `${t('Ppl_Days', days)}: ${active.join(' · ')}` : t('Ppl_QuietDays', days)}
      </span>
    </PersonButton>
  );
}

function Games() {
  const t = useText();
  const { server, queries, format } = useServer();
  const [all, setAll] = useState(false);
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const query = useQuery({ ...queries.membersGames(all, search), placeholderData: keepPreviousData });
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <Segments
          label={t('Ev_Show')}
          value={all ? 'all' : 'wanted'}
          onChange={(value) => setAll(value === 'all')}
          options={[
            { value: 'wanted', label: t('Ppl_Wanted') },
            { value: 'all', label: t('Ppl_AllGames') },
          ]}
        />
        <LinkButton href={`/app/servers/${server.id}/my-games`}>
          <Icon name="pencil" />
          {t('Ppl_MyGames')}
        </LinkButton>
        <Search value={text} onChange={setText} label={t('Ppl_FindGame')} />
      </div>
      <Loaded query={query} skeleton="h-96">
        {({ games, total }) =>
          games.length === 0 ? (
            <Empty title={t(search ? 'Ppl_NoGames' : 'Ppl_NoGamesYet')} body={t('Ppl_NoGamesBody')} />
          ) : (
            <div className={cn('transition-opacity duration-120', query.isPlaceholderData && 'opacity-50')}>
              <ul className={grid}>
                {games.map((game) => (
                  <li key={game.name} className="flex min-w-0">
                    <GameTile game={game} />
                  </li>
                ))}
              </ul>
              {total > games.length && (
                <p className="mt-4 text-small text-text-subtle">
                  {t('Ppl_FirstOf', format.number(games.length), format.number(total))}
                </p>
              )}
            </div>
          )
        }
      </Loaded>
    </>
  );
}

const answers = [
  ['want', 'Grp_Want', 'good'],
  ['can', 'Grp_Can', 'info'],
  ['wont', 'Grp_Wont', 'plain'],
] as const;
const namesShown = 6;

function GameTile({ game }: { game: MembersGame }) {
  const t = useText();
  const { person } = useServer();
  return (
    <Card className="flex w-full flex-col overflow-hidden">
      <div className="flex items-center gap-3 p-4 pb-3">
        <span className="grid h-11 w-24 shrink-0 place-items-center overflow-hidden rounded-control bg-surface-2 text-text-subtle">
          {game.imageUrl ? (
            <img
              src={game.imageUrl}
              alt=""
              loading="lazy"
              referrerPolicy="no-referrer"
              className="size-full object-cover"
            />
          ) : (
            <Icon name="games" />
          )}
        </span>
        <h2 className="min-w-0 flex-1 font-semibold wrap-anywhere">
          {game.url ? (
            <a href={game.url} target="_blank" rel="noreferrer" className="hover:underline">
              {game.name}
            </a>
          ) : (
            game.name
          )}
        </h2>
      </div>
      <dl className="space-y-2 border-t border-border p-4 pt-3 text-small">
        {answers.map(
          ([key, label, tone]) =>
            game[key].length > 0 && (
              <div key={key} className="flex items-start gap-2.5">
                <dt>
                  <Badge tone={tone}>
                    {t(label)} {game[key].length}
                  </Badge>
                </dt>
                <dd className="flex min-w-0 flex-wrap gap-x-2 gap-y-0.5 text-text-muted">
                  {game[key].slice(0, namesShown).map((id) => (
                    <PersonButton key={id} id={id} className="truncate hover:text-text hover:underline">
                      {person(id).name}
                    </PersonButton>
                  ))}
                  {game[key].length > namesShown && <span>+{game[key].length - namesShown}</span>}
                </dd>
              </div>
            ),
        )}
      </dl>
    </Card>
  );
}

function Birthdays() {
  const t = useText();
  const { server, session, person, queries, format } = useServer();
  return (
    <Loaded query={useQuery(queries.birthdays)} skeleton="h-80">
      {(list) => (
        <>
          <div className="mb-4 flex flex-wrap items-center gap-3">
            <p className="flex-1 basis-60 text-text-muted">{t('Ppl_BirthdaysLead')}</p>
            <LinkButton href={profileHref(server.id)} className="max-md:w-full">
              <Icon name="cake" />
              {t(list.some((row) => row.userId === session.userId) ? 'Ppl_MyBirthday' : 'Bday_Add')}
            </LinkButton>
          </div>
          {list.length === 0 ? (
            <Empty title={t('Ppl_NoBirthdays')} />
          ) : (
            <ul className={grid}>
              {list.map(({ userId, birthday }) => {
                const { name, avatarUrl } = person(userId);
                return (
                  <li key={userId} className="flex min-w-0">
                    <PersonButton
                      id={userId}
                      className={cn(
                        'relative isolate flex w-full items-center gap-3 rounded-card border border-border bg-surface p-4 transition-colors duration-120 hover:border-border-hover hover:bg-hover',
                        birthday.inDays === 0 && 'border-warn',
                      )}
                    >
                      <CardEffect id={userId} />
                      <Avatar id={userId} name={name} url={avatarUrl} className="size-10" />
                      <span className="min-w-0 flex-1">
                        <PersonName id={userId} className="font-medium" />
                        <span className="block text-small text-text-subtle">
                          {format.dayMonth(birthdayDate(birthday))}
                        </span>
                      </span>
                      <InDays days={birthday.inDays} />
                    </PersonButton>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </Loaded>
  );
}
