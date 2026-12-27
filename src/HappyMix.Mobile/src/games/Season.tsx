import { View } from 'react-native';
import type { SeasonBefore, SeasonChoice } from '@/api/generated';
import {
  chosenSeason,
  readSeason,
  type Season,
  type SeasonNumbers,
  seasonChanges,
  seasonNotes,
  seasonOptions,
} from '@/features/seasons';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { Card, Txt } from '../ui';

/** Which FACEIT season the page shows, and how much of it is saved. */
export function SeasonPicker({
  choice,
  asked = chosenSeason(choice),
  plain,
  onChange,
}: {
  choice: SeasonChoice;
  /** What was picked: it is ahead of the page while another season loads. */
  asked?: Season;
  /** Without the note on all time, where no lists of matches follow. */
  plain?: boolean;
  onChange: (season: Season | undefined) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const options = seasonOptions(t, format, choice);
  const value = options.some((option) => option.value === String(asked)) ? asked : chosenSeason(choice);
  const { about, missing } = seasonNotes(t, format, choice);
  return (
    <View style={{ gap: 8 }}>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Season_Label')}
          value={String(value)}
          onChange={(season) => onChange(readSeason(season))}
          options={options.map(({ dates, ...option }) => ({ ...option, hint: dates }))}
        />
      </View>
      {missing && (
        <Card>
          <Txt size="small" tone="muted">
            {missing}
          </Txt>
        </Card>
      )}
      {!(plain && choice.chosen === null) && (
        <Txt size="small" tone="subtle">
          {about}
        </Txt>
      )}
    </View>
  );
}

/** Someone's numbers against their season before. */
export function SeasonChanges({ now, before }: { now: SeasonNumbers; before: SeasonBefore }) {
  const t = useText();
  const { format } = useServer();
  return (
    <View style={{ gap: 2 }}>
      <Txt size="small" tone="subtle">
        {`${t('Season_Compared', before.season)} (${t.count('Stat_Games', before.games)})`}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', columnGap: 16, rowGap: 2 }}>
        {seasonChanges(t, format, now, before).map(({ key, name, value, text }) => (
          <View key={key} accessible style={{ flexDirection: 'row', gap: 4 }}>
            <Txt size="small" tone="muted">
              {name}
            </Txt>
            <Txt size="small" bold tone={value > 0 ? 'mint' : 'text'}>
              {text}
            </Txt>
          </View>
        ))}
        {before.elo !== null && (
          <Txt size="small" tone="muted">
            {t('Season_EloThen', format.number(before.elo))}
          </Txt>
        )}
      </View>
    </View>
  );
}
