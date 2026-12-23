import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import type { MemberMastery } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { RiotNotice } from '@/components/GameRank';
import { Badge, Button, Card } from '@/components/ui';
import { Pick } from '@/groups/MatchRow';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { PersonName } from '@/looks/PersonName';
import { PersonButton } from '@/people/PersonCard';
import { Empty, inputClass, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const atOnce = 24;

/** The champions each member plays the most, by League of Legends' own points. */
export function Mastery() {
  const t = useText();
  const { queries, session, person } = useServer();
  const [who, setWho] = useState<string>();
  const [text, setText] = useState('');
  const [shown, setShown] = useState(atOnce);
  return (
    <Loaded query={useQuery(queries.serverStats('lol'))} skeleton="h-120">
      {({ mastery }) => {
        if (mastery.length === 0) return <Empty title={t('Gf_NoMastery')} body={t('Gf_NoMasteryBody')} />;
        const people = [...new Set(mastery.map(({ userId }) => userId))].toSorted((a, b) =>
          person(a).name.localeCompare(person(b).name),
        );
        const chosen = who ?? (people.includes(session.userId) ? session.userId : '');
        const found = mastery.filter(
          (item) =>
            (!chosen || item.userId === chosen) &&
            item.champion.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()),
        );
        return (
          <div className="page-in space-y-4">
            <div className="flex flex-wrap gap-3">
              <select
                aria-label={t('Gf_Whose')}
                value={chosen}
                onChange={(event) => setWho(event.target.value)}
                className={cn(inputClass, 'sm:w-auto')}
              >
                <option value="">{t('Gf_Everyone')}</option>
                {people.map((id) => (
                  <option key={id} value={id}>
                    {person(id).name}
                  </option>
                ))}
              </select>
              <input
                type="search"
                aria-label={t('Gf_FindChampion')}
                placeholder={t('Gf_FindChampion')}
                value={text}
                onChange={(event) => setText(event.target.value)}
                className={cn(inputClass, 'sm:w-72')}
              />
            </div>
            {found.length === 0 ? (
              <Empty title={t('Gf_NoChampion')} />
            ) : (
              <ul className="grid auto-rows-fr grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {found.slice(0, shown).map((item) => (
                  <li key={`${item.account}-${item.champion}`} className="flex min-w-0">
                    <Champion item={item} showPerson={!chosen} />
                  </li>
                ))}
              </ul>
            )}
            {found.length > shown && (
              <Button className="w-full" onClick={() => setShown(shown + atOnce)}>
                {t('Nw_More')}
              </Button>
            )}
            <RiotNotice />
          </div>
        );
      }}
    </Loaded>
  );
}

function Champion({ item, showPerson }: { item: MemberMastery; showPerson: boolean }) {
  const t = useText();
  const { person, format } = useServer();
  const { name, avatarUrl } = person(item.userId);
  return (
    <Card className="flex w-full min-w-0 items-center gap-4 p-3">
      <Pick name={item.champion} url={item.imageUrl} className="size-14 rounded-control" />
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2">
          <b className="truncate font-semibold">{item.champion}</b>
          <Badge>{t('Gf_Level', item.level)}</Badge>
        </p>
        <p className="text-small text-text-muted">{t('Gf_Points', format.number(item.points))}</p>
        {showPerson ? (
          <PersonButton id={item.userId} className="mt-1 flex max-w-full items-center gap-2 text-small hover:underline">
            <Avatar id={item.userId} name={name} url={avatarUrl} className="size-5" />
            <PersonName id={item.userId} />
          </PersonButton>
        ) : (
          item.lastPlayed && (
            <p className="text-caption text-text-subtle">{t('Gf_LastPlayed', format.ago(item.lastPlayed))}</p>
          )
        )}
      </div>
    </Card>
  );
}
