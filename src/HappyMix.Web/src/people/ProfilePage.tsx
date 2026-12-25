import { useQuery } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Tabs } from '@/admin/parts';
import type { HomeYours, MemberCard, MemberProfilePage, MyProfile, ProfileRanking } from '@/api/generated';
import { removeMemberPicture, saveMyStatsSharing } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { RiotNotice } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Button, Card, LinkButton } from '@/components/ui';
import { Block, Confirm, Toggle } from '@/groups/parts';
import { GroupTile, groupHref } from '@/groups/tile';
import { YoursStrip } from '@/home/YoursStrip';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Dressed } from '@/looks/Dressed';
import { PersonName } from '@/looks/PersonName';
import { Loaded, useChange } from '@/plan/parts';
import { boardIcons } from '@/server/boards';
import { useScore } from '@/server/ranking';
import { useServer } from '@/shell/ServerContext';
import { Backdrop, overPicture } from './Backdrop';
import { BirthdayBlock } from './Birthday';
import { Badges, NowLines } from './CardView';
import { has, parts } from './card';
import { MyAccounts } from './MyAccounts';
import { MyActivity } from './MyActivity';
import { MyWatchlist } from './MyWatchlist';
import { editMyCard } from './PersonCard';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Prof_About'],
  ['watchlist', 'Prof_Watchlist'],
  ['accounts', 'Prof_Accounts'],
];

/** One's own page: what is on this server about me, my watch list and my other accounts. */
export function MyProfilePage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const { session } = useServer();
  const [key] = tabs.find(([item]) => item === tab) ?? [undefined];
  return (
    <Person memberId={session.userId}>
      {(card, profile) => (
        <>
          <Tabs
            label={t('Profile_Title')}
            page="me"
            open={key}
            items={tabs.map(([item, label]) => ({ key: item, label: t(label) }))}
          />
          {key === 'accounts' ? (
            <MyAccounts />
          ) : key === 'watchlist' && profile.mine ? (
            <MyWatchlist mine={profile.mine} groups={card.groups} />
          ) : (
            <About card={card} profile={profile} />
          )}
        </>
      )}
    </Person>
  );
}

/** Someone's page. One's own shows up the same way, with what only they see. */
export function ProfilePage({ memberId }: { memberId: string }) {
  const { session } = useServer();
  return memberId === session.userId ? (
    <MyProfilePage tab={undefined} />
  ) : (
    <Person memberId={memberId}>{(card, profile) => <About card={card} profile={profile} />}</Person>
  );
}

function Person({
  memberId,
  children,
}: {
  memberId: string;
  children: (card: MemberCard, profile: MemberProfilePage) => ReactNode;
}) {
  const { queries } = useServer();
  const card = useQuery(queries.card(memberId));
  const profile = useQuery(queries.profile(memberId));
  return (
    <Loaded query={card} skeleton="h-72">
      {(card) => (
        <>
          <Head card={card} />
          <Loaded query={profile} skeleton="h-96">
            {(profile) => children(card, profile)}
          </Loaded>
        </>
      )}
    </Loaded>
  );
}

function Head({ card }: { card: MemberCard }) {
  const t = useText();
  const { server, person, format } = useServer();
  const { name, avatarUrl } = person(card.userId);
  const hidden = parts.filter((part) => card.mine?.hidden.includes(part));
  return (
    <Card className="page-in mb-5 overflow-hidden">
      <Dressed id={card.userId}>
        <Backdrop card={card} plain="h-20 md:h-28" tall="aspect-3/1 max-h-64 w-full" />
        <div style={overPicture(card)} className="flex flex-wrap items-end gap-x-5 gap-y-3 px-4 pb-4 md:px-6 md:pb-5">
          <Avatar
            id={card.userId}
            name={name}
            url={avatarUrl}
            className="relative -mt-10 size-20 text-display ring-4 ring-surface md:-mt-12 md:size-28"
          />
          <div className="min-w-0 flex-1 basis-60 pt-3">
            <h1 className="text-[1.375rem]/8 font-semibold wrap-anywhere md:text-[1.75rem]/9">
              <PersonName id={card.userId} wrap />
            </h1>
            {card.about && <p className="text-text-muted wrap-anywhere">{card.about}</p>}
            <Badges card={card} roles={12} className="mt-2" />
            {hidden.length > 0 && (
              <p className="mt-2 text-small text-text-subtle">
                {t('Prof_Hidden', format.list(hidden.map((part) => t(`Card_${part}`).toLocaleLowerCase())))}
              </p>
            )}
          </div>
          <div className="flex gap-2 max-md:w-full">
            {card.mine && (
              <Button onClick={editMyCard} className="max-md:flex-1">
                <Icon name="pencil" />
                {t('Prof_Edit')}
              </Button>
            )}
            {server.administrator && !card.mine && (card.pictureAt || card.banner) && <RemovePicture card={card} />}
            {server.administrator && (
              <LinkButton
                href={`/app/servers/${server.id}/settings/members/${card.userId}`}
                aria-label={t('Mem_Everything')}
                title={t('Mem_Everything')}
                className="px-3"
              >
                <Icon name="admin" />
              </LinkButton>
            )}
          </div>
        </div>
      </Dressed>
    </Card>
  );
}

/** An administrator takes away a picture that doesn't belong here. */
function RemovePicture({ card }: { card: MemberCard }) {
  const t = useText();
  const { server, person } = useServer();
  const [open, setOpen] = useState(false);
  const remove = useChange({
    send: () => removeMemberPicture({ path: { guildId: server.id, memberId: card.userId }, throwOnError: true }),
    done: 'Card_PictureRemoved',
    after: () => setOpen(false),
    refresh: [['cards'], ['members', 'all']],
  });
  return (
    <>
      <Button
        aria-label={t('Card_RemovePicture')}
        title={t('Card_RemovePicture')}
        onClick={() => setOpen(true)}
        className="px-3"
      >
        <Icon name="picture" />
      </Button>
      <Confirm
        open={open}
        close={() => setOpen(false)}
        title={t('Card_RemovePictureAsk', person(card.userId).name)}
        action={t('Card_RemovePicture')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      >
        <p>{t('Card_RemovePictureHint')}</p>
      </Confirm>
    </>
  );
}

/** The numbers that others may see: ranks only. */
const ranksOf = ({ dota, cs2, lol }: MemberCard): HomeYours => ({
  coins: null,
  coinsToday: 0,
  items: null,
  itemsChange: null,
  currency: 'USD',
  dota,
  cs2,
  lol,
});

function About({ card, profile }: { card: MemberCard; profile: MemberProfilePage }) {
  const t = useText();
  const { server, queries } = useServer();
  const { mine } = profile;
  const { data: yours } = useQuery({ ...queries.yours, enabled: !!mine });
  const numbers = mine ? yours : ranksOf(card);
  const now = (['free', 'game', 'voice'] as const).some((part) => has(card, part));
  const live = (
    <>
      {now && (
        <Block title={t('Prof_Now')}>
          <NowLines card={card} />
        </Block>
      )}
      <BirthdayBlock profile={profile} />
    </>
  );
  const standing = (
    <>
      {card.groups.length > 0 && (
        <Block title={t(mine ? 'Card_MyGroups' : 'Card_Together')}>
          <ul className="space-y-2">
            {card.groups.map((group) => (
              <li key={group.id}>
                <Row href={groupHref(server.id, group.id)}>
                  <GroupTile server={server.id} group={group} className="size-7 text-caption" />
                  <span className="min-w-0 flex-1 truncate">{group.name}</span>
                </Row>
              </li>
            ))}
          </ul>
        </Block>
      )}
      <Places rankings={profile.rankings} />
    </>
  );
  const ranked = numbers && (['coins', 'items', 'dota', 'cs2', 'lol'] as const).some((item) => numbers[item] !== null);
  return (
    <div className="space-y-4">
      {ranked && <YoursStrip data={numbers} label={mine ? 'Block_yours' : 'Prof_Ranks'} />}
      {mine ? (
        <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-[minmax(0,1fr)_22rem]">
          <div className="min-w-0 space-y-4">
            <MyActivity />
            <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2">{standing}</div>
          </div>
          <div className="grid grid-cols-1 items-start gap-4 md:max-xl:grid-cols-2">
            {live}
            <Games mine={mine} />
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
          {live}
          {standing}
        </div>
      )}
      {!mine && !ranked && !now && !profile.birthday && profile.rankings.length === 0 && card.groups.length === 0 && (
        <p className="text-text-muted">{t('Card_Quiet')}</p>
      )}
      {numbers?.lol?.tier && <RiotNotice />}
    </div>
  );
}

/** Places on the server's leaderboard, this week and for all time. */
function Places({ rankings }: { rankings: ProfileRanking[] }) {
  const t = useText();
  const { server } = useServer();
  const score = useScore();
  if (rankings.length === 0) return null;
  return (
    <Block title={t('Lb_Title')}>
      <table className="-mt-2 mb-3 w-full text-small">
        <thead>
          <tr className="text-text-subtle">
            <td />
            <th scope="col" className="py-1.5 text-left font-normal">
              {t('Prof_Week')}
            </th>
            <th scope="col" className="py-1.5 text-left font-normal">
              {t('Act_Period_all')}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border border-t border-border">
          {rankings.map(({ kind, week, allTime }) => (
            <tr key={kind}>
              <th scope="row" className="py-2 pr-2 text-left font-medium">
                <span className="flex items-center gap-2">
                  <Icon name={boardIcons[kind]} className="size-4.5 shrink-0 text-text-subtle" />
                  {t(`Prof_Board_${kind}`)}
                </span>
              </th>
              {[week, allTime].map((place, index) => (
                <td key={index === 0 ? 'week' : 'all'} className="py-2 pr-1 align-top tabular-nums">
                  {place ? (
                    <>
                      <b className={cn('font-semibold', place.place === 1 && 'text-warn')}>#{place.place}</b>
                      <span className="block text-caption text-text-subtle">
                        {score(kind, place.score, place.matches)}
                      </span>
                    </>
                  ) : (
                    <span className="text-text-subtle">–</span>
                  )}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <Row href={`/app/servers/${server.id}/leaderboard`} icon="leaderboard">
        {t('Prof_WholeBoard')}
      </Row>
    </Block>
  );
}

/** A link over the whole width. */
export const Row = ({ href, icon, children }: { href: string; icon?: IconName; children: ReactNode }) => (
  <AppLink
    href={href}
    className="icon-host flex min-h-11 items-center gap-3 rounded-control border border-border px-3 py-1.5 font-medium transition-colors duration-120 hover:border-border-hover hover:bg-hover"
  >
    {icon && <Icon name={icon} className="text-text-muted" />}
    {children}
    <Icon name="next" className="ml-auto text-text-subtle" />
  </AppLink>
);

/** Game accounts, whether stats are shared, and where the rest is set. */
function Games({ mine }: { mine: MyProfile }) {
  const t = useText();
  const { server, session, queries, format } = useServer();
  const [asking, setAsking] = useState(false);
  const share = useChange<boolean>({
    send: (shares) => saveMyStatsSharing({ path: { guildId: server.id }, body: { shares }, throwOnError: true }),
    done: (shares) => t(shares ? 'Prof_StatsOn' : 'Prof_StatsOff'),
    show: (sharesStats, set) =>
      set(queries.profile(session.userId), (page) => ({ ...page, mine: page.mine && { ...page.mine, sharesStats } })),
    refresh: [['profiles'], ['cards'], ['home'], ['groups']],
  });
  return (
    <Block title={t('Prof_Games')}>
      {mine.steam.length > 0 ? (
        <ul className="mb-2 space-y-3">
          {mine.steam.map((account) => (
            <li key={account.url} className="flex items-center gap-3">
              <Avatar id={account.url} name={account.name} url={account.avatarUrl} />
              <span className="min-w-0 flex-1">
                <a
                  href={account.url}
                  target="_blank"
                  rel="noreferrer"
                  className="block truncate font-medium hover:underline"
                >
                  {account.name}
                </a>
                <span className="block text-small text-text-subtle">
                  {['Steam', account.label, account.isMain && t('Rec_Main').toLocaleLowerCase()]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              <Badge tone={account.verified ? 'good' : 'warn'}>
                {t(account.verified ? 'Rec_Verified' : 'Rec_NotVerified')}
              </Badge>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mb-2 text-small text-text-muted">{t('Prof_NoSteam')}</p>
      )}
      <Toggle
        label={t('Prof_ShareStats')}
        hint={t('Prof_ShareStatsHint')}
        checked={mine.sharesStats}
        onChange={(shares) => (shares ? share.mutate(true) : setAsking(true))}
      />
      <div className="mt-3 space-y-2">
        <Row href={`/app/servers/${server.id}/my-games`} icon="games">
          <span className="min-w-0 flex-1">
            {t('Games_Title')}
            <span className="block text-small font-normal text-text-subtle">
              {t('Prof_GamesCount', format.number(mine.wantedGames), format.number(mine.games))}
            </span>
          </span>
        </Row>
        <Row href={`/app/servers/${server.id}/availability`} icon="availability">
          <span className="min-w-0 flex-1">
            {t('Availability')}
            <span className="block text-small font-normal text-text-subtle">{t('Prof_HoursHint')}</span>
          </span>
        </Row>
      </div>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Prof_StatsAsk')}
        action={t('Mem_StatsAction')}
        onConfirm={() => {
          setAsking(false);
          share.mutate(false);
        }}
      >
        <p>{t('Prof_StatsBody')}</p>
      </Confirm>
    </Block>
  );
}
