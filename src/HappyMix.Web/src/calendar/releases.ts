import type { CalendarRelease } from '@/api/generated';
import type { Text, TextKey } from '@/lib/textKey';

/** The rules of what comes out from watchlists, for the site and the app. */

export const releaseKinds: Record<string, TextKey> = {
  series: 'Calendar_KindSeries',
  anime: 'Start_Anime',
  film: 'Watch_Film',
};

/** With an anime's title in the viewer's language, when somebody has translated it. */
export const inLanguage = (releases: CalendarRelease[], language: string) =>
  releases.map((release) => ({
    ...release,
    title: (language === 'uk' ? release.titleUk : language === 'ru' ? release.titleRu : null) || release.title,
  }));

/** Which episodes, or what starts. */
export function whatOf(t: Text, { season, first, last }: CalendarRelease) {
  if (first === null) return season === null ? t('Calendar_Premiere') : t('Calendar_SeasonStarts', season);
  if (last === null || last === first)
    return season === null ? t('Calendar_Episode', first) : t('Calendar_SeasonEpisode', season, first);
  return season === null ? t('Calendar_Episodes', first, last) : t('Calendar_SeasonEpisodes', season, first, last);
}
