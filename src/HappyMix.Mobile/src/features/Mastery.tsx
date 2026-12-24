import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { useState } from 'react';
import { View } from 'react-native';
import type { MemberMastery } from '@/api/generated';
import { RiotNotice } from '../games/Rank';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Card, Empty, Input, Loaded, PersonRow, Txt } from '../ui';

const atOnce = 24;

/** The champions each member plays the most, by League of Legends' own points. */
export function Mastery() {
  const { queries } = useServer();
  return <Loaded query={useQuery(queries.serverStats('lol'))}>{({ mastery }) => <Champions all={mastery} />}</Loaded>;
}

function Champions({ all }: { all: MemberMastery[] }) {
  const t = useText();
  const { session, person } = useServer();
  const [who, setWho] = useState<string>();
  const [text, setText] = useState('');
  const [shown, setShown] = useState(atOnce);
  if (all.length === 0) return <Empty title={t('Gf_NoMastery')} body={t('Gf_NoMasteryBody')} />;
  const people = [...new Set(all.map(({ userId }) => userId))]
    .map((id) => ({ value: id, label: person(id).name }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const chosen = who ?? (people.some(({ value }) => value === session.userId) ? session.userId : '');
  const found = all.filter(
    (item) =>
      (!chosen || item.userId === chosen) &&
      item.champion.toLocaleLowerCase().includes(text.trim().toLocaleLowerCase()),
  );
  return (
    <>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Gf_Whose')}
          value={chosen}
          onChange={setWho}
          options={[{ value: '', label: t('Gf_Everyone') }, ...people]}
        />
      </View>
      <Input label={t('Gf_FindChampion')} value={text} onChangeText={setText} />
      {found.length === 0 && <Empty title={t('Gf_NoChampion')} />}
      {found.slice(0, shown).map((item) => (
        <Champion key={`${item.account}-${item.champion}`} item={item} showPerson={!chosen} />
      ))}
      {found.length > shown && <Button onPress={() => setShown(shown + atOnce)}>{t('Nw_More')}</Button>}
      <RiotNotice />
    </>
  );
}

function Champion({ item, showPerson }: { item: MemberMastery; showPerson: boolean }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Image
          source={item.imageUrl ? { uri: item.imageUrl } : undefined}
          accessible={false}
          contentFit="cover"
          style={{ width: 56, height: 56, borderRadius: 8, backgroundColor: colors.surface2 }}
        />
        <View style={{ flex: 1 }}>
          <Txt bold lines={1}>
            {item.champion}
          </Txt>
          <Txt size="small" tone="muted">
            {t('Gf_Points', format.number(item.points))}
          </Txt>
          {item.lastPlayed && (
            <Txt size="caption" tone="subtle">
              {t('Gf_LastPlayed', format.ago(item.lastPlayed))}
            </Txt>
          )}
        </View>
        <Badge>{t('Gf_Level', item.level)}</Badge>
      </View>
      {showPerson && <PersonRow id={item.userId} />}
    </Card>
  );
}
