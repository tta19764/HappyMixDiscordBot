import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { openBrowserAsync } from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { episodesOf, genresOf, isOn, otherYear, type Premiere, premiere, type Slot } from '@/anime/season';
import { type AnimeCard, type AnimeWatchlist, addWatchTitle } from '@/api/generated';
import { useGroupChange } from '../changes';
import { type Format, noon } from '../format';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Bar, Button, Card, Icon, IconButton, Loaded, Rows, Sheet, Txt } from '../ui';

/** An anime's poster, or the first letter of its title when there is none. */
export function Cover({ title, height, dim }: { title: AnimeCard; height: number; dim?: boolean }) {
  const colors = useColors();
  const [broken, setBroken] = useState(false);
  const shape = { width: height * 0.7, height, borderRadius: 6, backgroundColor: colors.surface2 };
  return title.imageUrl && !broken ? (
    <Image
      source={title.imageUrl}
      style={[shape, dim && { opacity: 0.6 }]}
      contentFit="cover"
      transition={180}
      accessible={false}
      onError={() => setBroken(true)}
    />
  ) : (
    <View style={[shape, { alignItems: 'center', justifyContent: 'center' }]}>
      <Txt size="heading" tone="subtle">
        {title.title[0] ?? ''}
      </Txt>
    </View>
  );
}

/** Its kind when it isn't a usual series, genres and rating. */
function Facts({ title, format }: { title: AnimeCard; format: Format }) {
  const t = useText();
  const facts = [
    title.format !== 'series' && t(`Anime_Kind_${title.format}`),
    title.rating && `★ ${format.number(title.rating, 1)}`,
    ...genresOf(title, t).slice(0, 3),
  ].filter(Boolean);
  if (facts.length === 0) return null;
  return (
    <Txt size="small" tone="subtle">
      {facts.join(' · ')}
    </Txt>
  );
}

/** How many episodes are out, how many there will be, and when the next one comes or when it all starts. */
function When({ title, premiere, format }: { title: AnimeCard; premiere?: Premiere; format: Format }) {
  const t = useText();
  const { state, next, out, total } = title;
  const episodes = title.format !== 'film' && (
    <Txt size="small" tone="muted">
      {t(`Anime_Eps_${episodesOf(title)}`, out ?? 0, total ?? 0)}
    </Txt>
  );
  if (state === 'coming' && premiere)
    return (
      <>
        <Txt bold={!!premiere.day} tone={premiere.day ? 'text' : 'muted'}>
          {premiere.at
            ? `${format.shortDate(premiere.at)}${otherYear(premiere)}, ${format.time(premiere.at)}`
            : premiere.day
              ? format.shortDate(noon(premiere.day)) + otherYear(premiere)
              : premiere.month
                ? t('Anime_NoDay', format.month(`${premiere.month}-15`) + otherYear(premiere))
                : premiere.year
                  ? t('Anime_NoMonth', String(premiere.year))
                  : t('Anime_NoDate')}
        </Txt>
        {episodes}
      </>
    );
  return (
    <>
      {state !== 'finished' && (
        <Txt size="small" bold={!!next} tone={next ? 'text' : 'muted'}>
          {next
            ? t('Anime_NextAt', next.number, format.day(next.at), format.time(next.at))
            : t(state === 'paused' ? 'Anime_Paused' : 'Anime_NoNext')}
        </Txt>
      )}
      {episodes}
      {title.format !== 'film' && out !== null && total !== null && <Bar value={Math.min(1, out / total)} good />}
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
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={title.title} onPress={() => onOpen(title)}>
      <Card style={{ flexDirection: 'row', gap: 12, padding: 12 }}>
        <Cover title={title} height={124} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt bold lines={3}>
            {title.title}
          </Txt>
          <Facts title={title} format={format} />
          <When title={title} premiere={premiere} format={format} />
        </View>
        <IconButton
          icon={lists.some((list) => isOn(list, title)) ? 'check' : 'plus'}
          label={t('Anime_Add', title.title)}
          onPress={() => onOpen(title)}
        />
      </Card>
    </Pressable>
  );
}

/** One episode of the timetable; pressing it tells more and puts the title on a list. */
export function SlotRow({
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
    <Pressable
      accessibilityRole="button"
      onPress={() => onOpen(title)}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12 }}
    >
      <View style={{ width: 50 }}>
        <Txt bold tone={aired ? 'muted' : 'text'}>
          {format.time(episode.at)}
        </Txt>
        {aired && (
          <Txt size="caption" tone="mint">
            {t('Anime_IsOut')}
          </Txt>
        )}
      </View>
      <Cover title={title} height={72} dim={aired} />
      <View style={{ flex: 1, gap: 3, alignItems: 'flex-start' }}>
        <Txt bold lines={2} tone={aired ? 'muted' : 'text'}>
          {title.title}
        </Txt>
        <Txt size="small" tone="subtle">
          {title.total === null
            ? t('Anime_Episode', episode.number)
            : t('Anime_EpisodeOf', episode.number, title.total)}
        </Txt>
        {mark && <Badge tone="info">{t(mark)}</Badge>}
      </View>
    </Pressable>
  );
}

/** An anime with the watchlists it can go on: one's own and those of the groups one manages. */
export function AnimeSheet({ title, format, close }: { title: AnimeCard; format: Format; close: () => void }) {
  const t = useText();
  const { queries } = useServer();
  const lists = useQuery(queries.animeWatchlists);
  const { url } = title;
  return (
    <Sheet open close={close} title={title.title}>
      <View style={{ flexDirection: 'row', gap: 14 }}>
        <Cover title={title} height={150} />
        <View style={{ flex: 1, gap: 5 }}>
          {title.otherTitle && (
            <Txt size="small" tone="muted">
              {title.otherTitle}
            </Txt>
          )}
          <Facts title={title} format={format} />
          <When title={title} premiere={premiere(title, format.dateOf)} format={format} />
        </View>
      </View>
      {url && (
        <Button icon="external" onPress={() => void openBrowserAsync(url)}>
          {t('Anime_Page')}
        </Button>
      )}
      <Txt bold>{t('Anime_AddTo')}</Txt>
      <Txt size="small" tone="muted">
        {t('Anime_AddHint')}
      </Txt>
      <Loaded query={lists}>
        {(all) => (
          <Rows>
            {all
              .filter((list) => list.canAdd || isOn(list, title))
              .map((list) => (
                <List key={list.groupId} list={list} title={title} />
              ))}
          </Rows>
        )}
      </Loaded>
    </Sheet>
  );
}

function List({ list, title }: { list: AnimeWatchlist; title: AnimeCard }) {
  const t = useText();
  const colors = useColors();
  const { server } = useServer();
  const name = list.name ?? t('Anime_MyList');
  const add = useGroupChange({
    send: () =>
      addWatchTitle({
        path: { guildId: server.id, groupId: list.groupId },
        body: { kind: 'anime', source: 'anilist', externalId: title.id, url: null, title: null },
        throwOnError: true,
      }),
    done: () => t('Anime_Added', name),
  });
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 60, paddingHorizontal: 12 }}>
      <Icon name={list.name === null ? 'me' : 'groups'} color={colors.subtle} />
      <Txt bold style={{ flex: 1 }}>
        {name}
      </Txt>
      {isOn(list, title) ? (
        <>
          <Icon name="check" size={18} color={colors.mint} />
          <Txt size="small" tone="mint">
            {t('Anime_OnList')}
          </Txt>
        </>
      ) : (
        <Button icon="plus" busy={add.isPending} onPress={() => add.mutate()}>
          {t('Grp_Add')}
        </Button>
      )}
    </View>
  );
}
