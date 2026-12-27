import { useState } from 'react';
import { View } from 'react-native';
import {
  anySouvenir,
  heroes,
  heroOf,
  type Souvenir,
  say,
  souvenirsFor,
  withSouvenir,
} from '@/features/dota-event/event';
import { useServer, useText } from '../../server';
import { Badge, Button, Card, Empty, Input, Toggle, Txt } from '../../ui';
import { Chooser, HeroPicture, type Props, SouvenirPicture } from './parts';

const atOnce = 16;

/** Every souvenir with its picture: what it does, for whom, and whether it helps to win. */
export function Souvenirs({ run, onChange }: Props) {
  const t = useText();
  const [filter, setFilter] = useState({ ...anySouvenir, whose: run.hero });
  const [shown, setShown] = useState(atOnce);
  const found = souvenirsFor(filter);
  const change = (next: Partial<typeof filter>) => {
    setFilter({ ...filter, ...next });
    setShown(atOnce);
  };
  const whose = [
    { key: 'all', name: t('De_WhoseAll') },
    { key: 'shared', name: t('De_WhoseShared') },
    ...heroes.map(({ key, name }) => ({
      key,
      name,
      picture: <HeroPicture hero={key} />,
    })),
  ];
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Txt size="small" tone="muted">
          {t('De_SouvenirFacts')}
        </Txt>
        <Input label={t('De_FindSouvenir')} value={filter.search} onChangeText={(search) => change({ search })} />
        <Chooser
          label={t('De_Whose')}
          shown={whose.find(({ key }) => key === filter.whose)?.name}
          chosen={[filter.whose]}
          find={t('De_FindName')}
          options={(search) => whose.filter(({ name }) => name.toLowerCase().includes(search.trim().toLowerCase()))}
          onChoose={(key) => change({ whose: key })}
        />
        <Toggle label={t('De_OnlyGood')} value={filter.good} onChange={(good) => change({ good })} />
      </Card>
      {found.length === 0 && <Empty title={t('De_NoSouvenir')} body={t('De_NoHeroBody')} />}
      {found.slice(0, shown).map((one) => (
        <One
          key={one.key}
          souvenir={one}
          has={run.souvenirs.includes(one.key)}
          onToggle={() => onChange(withSouvenir(run, one.key))}
        />
      ))}
      {found.length > shown && <Button onPress={() => setShown(shown + atOnce)}>{t('De_ShowMore')}</Button>}
    </>
  );
}

function One({ souvenir, has, onToggle }: { souvenir: Souvenir; has: boolean; onToggle: () => void }) {
  const t = useText();
  const { format } = useServer();
  const { hero, more, by } = souvenir;
  const best = hero
    ? t('De_OnlyFor', heroOf(hero).name)
    : by.length > 0 && t('De_Best', by.map((one) => heroOf(one.hero).name).join(', '));
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <SouvenirPicture souvenir={souvenir} />
        <View style={{ flex: 1, gap: 4 }}>
          <Txt bold>{say(souvenir.name, t.language)}</Txt>
          <View style={{ flexDirection: 'row' }}>
            <Badge tone={more === null ? 'plain' : more >= 2 ? 'good' : more <= -2 ? 'warn' : 'plain'}>
              {more === null ? t('De_FewRuns') : t('De_More', `${more > 0 ? '+' : ''}${format.number(more)}`)}
            </Badge>
          </View>
        </View>
      </View>
      <Txt>{souvenir.text[t.language]}</Txt>
      {best && (
        <Txt size="small" tone="muted">
          {best}
        </Txt>
      )}
      <Button selected={has} icon={has ? 'check' : 'plus'} onPress={onToggle}>
        {t('De_Have')}
      </Button>
    </Card>
  );
}
