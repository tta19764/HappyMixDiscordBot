import { useState } from 'react';
import type { AnimeCard, AnimeWatchlist } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Bar, Card, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { type Format, noon } from '@/lib/format';
import { useText } from '@/lib/useText';
import { episodesOf, genresOf, isOn, otherYear, type Premiere, type Slot } from './season';

/** An anime's poster, or the first letter of its title when there is none. */
export function Cover({ title, className }: { title: AnimeCard; className?: string }) {
  const [broken, setBroken] = useState(false);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'grid shrink-0 place-items-center overflow-hidden rounded-control bg-surface-2 text-xl text-text-subtle',
        className,
      )}
    >
      {title.imageUrl && !broken ? (
        <img
          src={title.imageUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setBroken(true)}
          className="size-full object-cover group-hover:scale-105 motion-safe:transition-transform motion-safe:duration-180"
        />
      ) : (
        title.title[0]
      )}
    </span>
  );
}

/** Its kind when it isn't a usual series, genres and rating. */
export function Facts({ title, format }: { title: AnimeCard; format: Format }) {
  const t = useText();
  const facts = [
    title.format !== 'series' && t(`Anime_Kind_${title.format}`),
    title.rating && `★ ${format.number(title.rating, 1)}`,
    ...genresOf(title, t).slice(0, 3),
  ].filter(Boolean);
  return <p className="text-small text-text-subtle">{facts.join(' · ')}</p>;
}

/** How many episodes are out, how many there will be, and when the next one comes or when it all starts. */
export function When({ title, premiere, format }: { title: AnimeCard; premiere?: Premiere; format: Format }) {
  const t = useText();
  const { state, next, out, total } = title;
  const episodes = title.format !== 'film' && t(`Anime_Eps_${episodesOf(title)}`, out ?? 0, total ?? 0);
  if (state === 'coming' && premiere)
    return (
      <>
        <p className={cn('font-semibold', !premiere.day && 'font-medium text-text-muted')}>
          {premiere.at
            ? `${format.shortDate(premiere.at)}${otherYear(premiere)}, ${format.time(premiere.at)}`
            : premiere.day
              ? format.shortDate(noon(premiere.day)) + otherYear(premiere)
              : premiere.month
                ? t('Anime_NoDay', format.month(Number(premiere.month.slice(5))) + otherYear(premiere))
                : premiere.year
                  ? t('Anime_NoMonth', String(premiere.year))
                  : t('Anime_NoDate')}
        </p>
        {episodes && <p className="text-small text-text-muted">{episodes}</p>}
      </>
    );
  return (
    <>
      {state !== 'finished' && (
        <p className={cn('text-small', next ? 'font-medium' : 'text-text-muted')}>
          {next
            ? t('Anime_NextAt', next.number, format.day(next.at), format.time(next.at))
            : t(state === 'paused' ? 'Anime_Paused' : 'Anime_NoNext')}
        </p>
      )}
      {episodes && <p className="text-small text-text-muted">{episodes}</p>}
      {title.format !== 'film' && out !== null && total !== null && (
        <div className="mt-1.5">
          <Bar value={Math.min(1, out / total)} tone="good" />
        </div>
      )}
    </>
  );
}

export function TitleCard({
  title,
  premiere,
  format,
  lists,
  onOpen,
}: {
  title: AnimeCard;
  premiere?: Premiere;
  format: Format;
  lists: AnimeWatchlist[];
  onOpen: (title: AnimeCard) => void;
}) {
  const t = useText();
  const saved = lists.some((list) => isOn(list, title));
  return (
    <Card className="group flex w-full min-w-0 gap-4 p-3 transition-colors duration-120 hover:border-border-hover">
      <Cover title={title} className="h-32 w-22" />
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h4 className="line-clamp-2 font-semibold wrap-anywhere" title={title.title}>
          {title.url ? (
            <a href={title.url} target="_blank" rel="noreferrer" className="hover:underline">
              {title.title}
            </a>
          ) : (
            title.title
          )}
        </h4>
        <Facts title={title} format={format} />
        <div className="mt-auto">
          <When title={title} premiere={premiere} format={format} />
        </div>
      </div>
      <div className="flex shrink-0 flex-col items-end justify-between">
        <IconButton
          label={t('Anime_Add', title.title)}
          className={cn('-mt-1 -mr-1 border-transparent', saved && 'text-mint')}
          onClick={() => onOpen(title)}
        >
          <Icon name={saved ? 'check' : 'plus'} />
        </IconButton>
      </div>
    </Card>
  );
}

/** One episode of the timetable; pressing it tells more and puts the title on a list. */
export function SlotButton({
  slot: { episode, title, aired },
  format,
  onOpen,
}: {
  slot: Slot;
  format: Format;
  onOpen: (title: AnimeCard) => void;
}) {
  const t = useText();
  const mark =
    episode.number === 1 ? 'Anime_First' : title.total !== null && episode.number === title.total ? 'Anime_Last' : null;
  return (
    <button
      type="button"
      onClick={() => onOpen(title)}
      className="group flex w-full min-w-0 items-start gap-3 rounded-card border border-border bg-surface p-2.5 text-left transition-colors duration-120 hover:border-border-hover xl:gap-2 xl:p-2"
    >
      <Cover title={title} className={cn('h-20 w-14 xl:h-14 xl:w-10', aired && 'opacity-60')} />
      <span className={cn('min-w-0 flex-1', aired && 'text-text-muted')}>
        <span className="flex flex-wrap items-center gap-x-2">
          <time dateTime={episode.at} className="font-semibold tabular-nums">
            {format.time(episode.at)}
          </time>
          {aired && <span className="text-caption text-mint">{t('Anime_IsOut')}</span>}
        </span>
        <span className="line-clamp-2 text-small font-medium wrap-anywhere">{title.title}</span>
        <span className="block text-caption text-text-subtle">
          {title.total === null
            ? t('Anime_Episode', episode.number)
            : t('Anime_EpisodeOf', episode.number, title.total)}
        </span>
        {mark && <Badge tone="info">{t(mark)}</Badge>}
      </span>
    </button>
  );
}
