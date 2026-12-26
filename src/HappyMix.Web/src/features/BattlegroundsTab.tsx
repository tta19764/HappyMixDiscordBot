import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { useMemo, useState } from 'react';
import { Note } from '@/admin/parts';
import type { BattlegroundsCard, BattlegroundsPage } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, Card, Spinner } from '@/components/ui';
import { useText } from '@/lib/useText';
import { Empty, Loaded, Segments } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { CardRow, CardSheet, CardTile } from './BattlegroundsCard';
import {
  ActiveFilters,
  CardSearch,
  type FilterProps,
  MoreFilters,
  TierFilter,
  TypeFilter,
} from './BattlegroundsFilters';
import { Patches, ShowMore } from './BattlegroundsPatches';
import { atOnce, type CardChoice, cleared, filterCount, find, kinds, kindsIn, readCards } from './battlegrounds';

/** Hearthstone Battlegrounds: the cards there are now, and what patches changed. */
export function Battlegrounds({ tab, choice }: { tab: string | undefined; choice: CardChoice }) {
  const { queries, server } = useServer();
  const navigate = useNavigate();
  const query = useQuery(queries.battlegrounds);
  const change = (next: CardChoice) =>
    void navigate({
      to: '/servers/$serverId/games/{-$game}/{-$tab}',
      params: { serverId: server.id, game: 'battlegrounds', tab },
      search: readCards({ ...next }),
      // Back closes an open card; filters don't fill the history.
      replace: !next.card || Boolean(choice.card),
      resetScroll: false,
    });
  return (
    <Loaded query={query} skeleton="h-120">
      {(page) =>
        page.build === null ? (
          <Reading failed={page.failed} />
        ) : (
          <div className="space-y-4">
            <Notes page={page} />
            {tab === 'patches' ? (
              <Patches page={page} choice={choice} change={change} />
            ) : (
              <Cards cards={page.cards} choice={choice} change={change} />
            )}
            <Source page={page} />
          </div>
        )
      }
    </Loaded>
  );
}

function Reading({ failed }: { failed: boolean }) {
  const t = useText();
  return (
    <Card className="flex items-center gap-4 p-5" role="status">
      {failed ? <Icon name="refresh" className="text-text-subtle" /> : <Spinner />}
      <div>
        <h2 className="font-semibold">{t(failed ? 'Hs_Failed' : 'Hs_Reading')}</h2>
        <p className="text-text-muted">{t(failed ? 'Hs_FailedBody' : 'Hs_ReadingBody')}</p>
      </div>
    </Card>
  );
}

function Notes({ page }: { page: BattlegroundsPage }) {
  const t = useText();
  return (
    <>
      {page.failed && <Note tone="warn">{t('Hs_Old')}</Note>}
      {t.language === 'uk' && <Note tone="warn">{t('Hs_NoUkrainian')}</Note>}
    </>
  );
}

function Cards({ cards, choice, change }: FilterProps & { cards: BattlegroundsCard[] }) {
  const t = useText();
  const { format } = useServer();
  const [filtering, setFiltering] = useState(false);
  const { card: open, view, ...looked } = choice;
  // Another choice starts from the top again.
  const asked = JSON.stringify(looked);
  const [more, setMore] = useState({ asked, most: atOnce });
  const most = more.asked === asked ? more.most : atOnce;
  const { found, counts, total } = useMemo(() => find(cards, choice, t.language, t), [cards, choice, t]);
  const kind = choice.kind ?? 'minion';
  const ofKind = useMemo(() => cards.filter((card) => kind === 'all' || card.kind === kind), [cards, kind]);
  const shown = cards.find(({ id }) => id === open);
  const look = (card: BattlegroundsCard) => change({ ...choice, card: card.id });
  const count = filterCount(choice);
  return (
    <>
      <div className="flex gap-2 md:gap-3">
        <CardSearch choice={choice} change={change} />
        <Button onClick={() => setFiltering(true)} aria-label={t('Hs_Filters')} className="max-md:px-3">
          <Icon name="settings" />
          <span className="max-md:sr-only">{t('Hs_Filters')}</span>
          {count > 0 && <span className="text-text-subtle">{count}</span>}
        </Button>
      </div>
      <Segments
        label={t('Hs_Kind')}
        value={kind}
        onChange={(next) => change({ ...choice, kind: next })}
        options={[...kindsIn(cards), 'all' as const].map((value) => ({
          value,
          label: (
            <>
              {t(value === 'all' ? 'Hs_All' : kinds[value])}
              <span className="text-text-subtle">{format.number(value === 'all' ? total : (counts[value] ?? 0))}</span>
            </>
          ),
        }))}
      />
      {/* Heroes have neither a tier nor a type. */}
      {(kind !== 'hero' || choice.tier || choice.type) && (
        <>
          <TierFilter choice={choice} change={change} />
          <TypeFilter choice={choice} change={change} cards={cards} lobby />
        </>
      )}
      <ActiveFilters choice={choice} change={change} />
      <div className="flex min-h-10 items-center justify-between gap-3">
        <p className="text-small text-text-muted" aria-live="polite">
          {t.count('Hs_Found', found.length)}
        </p>
        <Segments
          label={t('Hs_View')}
          value={view ?? 'cards'}
          onChange={(next) => change({ ...choice, view: next === 'list' ? 'list' : undefined })}
          options={[
            { value: 'cards' as const, label: t('Hs_View_cards') },
            { value: 'list', label: t('Hs_View_list') },
          ]}
        />
      </div>
      {found.length === 0 ? (
        <Empty title={t('Hs_None')} body={t(total > 0 ? 'Hs_NoneElsewhere' : 'Hs_NoneBody')}>
          <div className="flex flex-wrap gap-2">
            {total > 0 && (
              <Button onClick={() => change({ ...choice, kind: 'all' })}>{t.count('Hs_Show', total)}</Button>
            )}
            <Button onClick={() => change(cleared(choice))}>{t('Hs_Clear')}</Button>
          </div>
        </Empty>
      ) : view === 'list' ? (
        <ul className="page-in grid gap-2 lg:grid-cols-2">
          {found.slice(0, most).map((card) => (
            <li key={card.id} className="flex min-w-0">
              <CardRow card={card} onOpen={() => look(card)} />
            </li>
          ))}
        </ul>
      ) : (
        <ul className="page-in grid grid-cols-2 gap-3 sm:grid-cols-[repeat(auto-fill,minmax(11rem,1fr))]">
          {found.slice(0, most).map((card) => (
            <li key={card.id} className="flex min-w-0">
              <CardTile card={card} onOpen={() => look(card)} />
            </li>
          ))}
        </ul>
      )}
      <ShowMore left={found.length - most} onMore={() => setMore({ asked, most: most + atOnce })} />
      {filtering && (
        <MoreFilters
          choice={choice}
          change={change}
          cards={ofKind}
          found={found.length}
          close={() => setFiltering(false)}
        />
      )}
      {shown && (
        <CardSheet card={shown} cards={cards} onOpen={look} close={() => change({ ...choice, card: undefined })} />
      )}
    </>
  );
}

/** Where the cards are from, how fresh they are and what they can't say. */
function Source({ page }: { page: BattlegroundsPage }) {
  const t = useText();
  const { format } = useServer();
  return (
    <footer className="space-y-1 border-t border-border pt-4 text-small text-text-subtle">
      <p>
        {page.at && t('Hs_From_Build', format.date(page.at))}{' '}
        {page.checkedAt && t('Hs_Checked', format.moment(page.checkedAt))}
      </p>
      <p>{t('Hs_Late')}</p>
      <p>{t('Hs_Credit')}</p>
      <p className="flex flex-wrap gap-x-4">
        {[
          ['hearthstonejson.com', 'https://hearthstonejson.com/'],
          ['hearthstone.blizzard.com', 'https://hearthstone.blizzard.com/battlegrounds'],
        ].map(([name, href]) => (
          <a
            key={name}
            href={href}
            target="_blank"
            rel="noreferrer"
            className="inline-flex min-h-9 items-center gap-1.5 underline max-md:min-h-11"
          >
            {name}
            <Icon name="external" className="size-3.5" />
          </a>
        ))}
      </p>
    </footer>
  );
}
