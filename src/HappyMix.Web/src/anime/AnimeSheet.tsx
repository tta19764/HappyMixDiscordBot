import { useQuery } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { type AnimeCard, type AnimeWatchlist, addWatchTitle } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, LinkButton } from '@/components/ui';
import { useGroupChange } from '@/groups/parts';
import type { Format } from '@/lib/format';
import { useText } from '@/lib/useText';
import { Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Cover, Facts, When } from './parts';
import { isOn, premiere } from './season';

/** An anime with the watchlists it can go on: one's own and those of the groups one manages. */
export function AnimeSheet({
  title,
  format,
  close,
}: {
  title: AnimeCard | undefined;
  format: Format;
  close: () => void;
}) {
  const t = useText();
  const { queries } = useServer();
  const lists = useQuery(queries.animeWatchlists);
  // The last one stays in the panel while it closes.
  const [shown, setShown] = useState(title);
  useEffect(() => {
    if (title) setShown(title);
  }, [title]);
  const anime = title ?? shown;
  return (
    <Sheet open={title !== undefined} onOpenChange={(open) => !open && close()} title={anime?.title ?? ''}>
      {anime && (
        <div className="space-y-5">
          <div className="flex gap-4">
            <Cover title={anime} className="h-40 w-28" />
            <div className="min-w-0 flex-1 space-y-1.5">
              {anime.otherTitle && <p className="text-small text-text-muted wrap-anywhere">{anime.otherTitle}</p>}
              <Facts title={anime} format={format} />
              <When title={anime} premiere={premiere(anime, format.dateOf)} format={format} />
              {anime.url && (
                <LinkButton href={anime.url} target="_blank" rel="noreferrer" className="mt-1">
                  <Icon name="external" />
                  {t('Anime_Page')}
                </LinkButton>
              )}
            </div>
          </div>
          <section>
            <h3 className="font-semibold">{t('Anime_AddTo')}</h3>
            <p className="mt-1 mb-3 text-small text-text-muted">{t('Anime_AddHint')}</p>
            <Loaded query={lists} skeleton="h-32">
              {(all) => (
                <ul className="divide-y divide-border rounded-card border border-border">
                  {all
                    .filter((list) => list.canAdd || isOn(list, anime))
                    .map((list) => (
                      <li key={list.groupId}>
                        <List list={list} anime={anime} />
                      </li>
                    ))}
                </ul>
              )}
            </Loaded>
          </section>
        </div>
      )}
    </Sheet>
  );
}

function List({ list, anime }: { list: AnimeWatchlist; anime: AnimeCard }) {
  const t = useText();
  const { server } = useServer();
  const name = list.name ?? t('Anime_MyList');
  const add = useGroupChange({
    send: () =>
      addWatchTitle({
        path: { guildId: server.id, groupId: list.groupId },
        body: { kind: 'anime', source: 'anilist', externalId: anime.id, url: null, title: null },
        throwOnError: true,
      }),
    done: () => t('Anime_Added', name),
  });
  return (
    <div className="flex min-h-13 items-center gap-3 px-3 py-2">
      <Icon name={list.name === null ? 'me' : 'groups'} className="text-text-subtle" />
      <span className="min-w-0 flex-1 font-medium wrap-anywhere">{name}</span>
      {isOn(list, anime) ? (
        <span className="page-in flex items-center gap-1.5 text-small text-mint">
          <Icon name="check" />
          {t('Anime_OnList')}
        </span>
      ) : (
        <Button aria-label={`${t('Grp_Add')}: ${name}`} busy={add.isPending} onClick={() => add.mutate()}>
          <Icon name="plus" />
          {t('Grp_Add')}
        </Button>
      )}
    </div>
  );
}
