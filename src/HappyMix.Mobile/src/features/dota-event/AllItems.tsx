import { useState } from 'react';
import { View } from 'react-native';
import { anyItem, itemKinds, itemsBy } from '@/features/dota-event/assembly';
import { heroOf, item, say } from '@/features/dota-event/event';
import { useText } from '../../server';
import { useColors } from '../../theme';
import { Button, Card, Empty, Input, Segments, Toggle, Txt } from '../../ui';
import { Gold, ItemButton, ItemPicture, type Props } from './parts';

const atOnce = 20;

/** Every item of the event as a tile; a press opens what it is built of and what it goes into. */
export function AllItems({ run }: Props) {
  const t = useText();
  const colors = useColors();
  const [filter, setFilter] = useState(anyItem);
  // Many pictures at once would make the phone wait.
  const [open, setOpen] = useState<string[]>([]);
  const found = itemsBy(filter);
  const bought = run.bought[run.hero] ?? [];
  return (
    <>
      <Card style={{ gap: 12 }}>
        <Txt size="small" tone="muted">
          {t('De_ItemsLead')}
        </Txt>
        <Input
          label={t('De_FindItem')}
          value={filter.search}
          onChangeText={(search) => setFilter({ ...filter, search })}
        />
        <Segments
          value={filter.kind}
          options={[
            { value: 'all' as const, label: t('De_ItemsAll') },
            ...itemKinds.map((kind) => ({ value: kind, label: t(`De_Item_${kind}`) })),
          ]}
          onChange={(kind) => setFilter({ ...filter, kind })}
        />
        <Toggle
          label={t('De_ItemsFor', heroOf(run.hero).name)}
          value={filter.hero !== null}
          onChange={(own) => setFilter({ ...filter, hero: own ? run.hero : null })}
        />
      </Card>
      {found.length === 0 && <Empty title={t('De_NoItem')} body={t('De_NoHeroBody')} />}
      {found.map(({ kind, keys }) => {
        const shown = open.includes(kind) ? keys : keys.slice(0, atOnce);
        return (
          <View key={kind} style={{ gap: 10 }}>
            <Txt size="heading">
              {t(`De_Item_${kind}`)} · {keys.length}
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 8 }}>
              {shown.map((key) => (
                <ItemButton
                  key={key}
                  item={key}
                  label={bought.includes(key) ? t('De_Have') : undefined}
                  style={{
                    width: '48.8%',
                    minHeight: 64,
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 10,
                    padding: 8,
                    borderRadius: 8,
                    borderWidth: 1,
                    borderColor: bought.includes(key) ? 'transparent' : colors.border,
                    backgroundColor: bought.includes(key) ? colors.mintTint : colors.surface,
                  }}
                >
                  <ItemPicture item={key} />
                  <View style={{ flex: 1 }}>
                    <Txt size="small" bold lines={2}>
                      {say(item(key).name, t.language)}
                    </Txt>
                    <Gold value={item(key).cost} />
                  </View>
                </ItemButton>
              ))}
            </View>
            {shown.length < keys.length && (
              <Button onPress={() => setOpen([...open, kind])}>{t('De_ShowAll', keys.length)}</Button>
            )}
          </View>
        );
      })}
    </>
  );
}
