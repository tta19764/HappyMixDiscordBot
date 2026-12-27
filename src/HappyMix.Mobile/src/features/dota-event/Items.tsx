import { useState } from 'react';
import { View } from 'react-native';
import {
  buildWith,
  carried,
  firstBuys,
  itemsNext,
  itemsToAdd,
  places,
  swapsFor,
  type Wanted,
} from '@/features/dota-event/advice';
import { goldOfRun, item, reasons, say, stages, troubles, withBought } from '@/features/dota-event/event';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Button, Card, Rows, Txt } from '../../ui';
import { Fold } from '../parts';
import { Chooser, Gold, Have, type HeroProps, ItemPicture, Own, Raised } from './parts';

const shown = 3;

/** The items: the next ones first, then what is already bought. */
export function Items({ hero, run, onChange }: HeroProps) {
  const t = useText();
  const { format } = useServer();
  const [all, setAll] = useState(false);
  const build = buildWith(hero, run);
  const bought = run.bought[hero.key] ?? [];
  const next = itemsNext(build, bought);
  const first = firstBuys(build, bought);
  const swaps = swapsFor(build, bought);
  const owned = carried(bought);
  const buy = (key: string) => onChange(withBought(run, key));
  return (
    <>
      <View style={{ gap: 2 }}>
        <Txt size="heading">{t('De_ItemsNext')}</Txt>
        <Txt size="small" tone="muted">
          {t('De_TooMuch', format.number(goldOfRun))}
        </Txt>
      </View>
      {next.length === 0 ? (
        <Card>
          <Txt bold>{t(build.items.some((step) => !bought.includes(step.item)) ? 'De_NoPlace' : 'De_BuildDone')}</Txt>
        </Card>
      ) : (
        <Rows>
          {next.slice(0, all ? next.length : shown).map((one, index) => (
            <Row key={one.key} wanted={one} first={index === 0} onBuy={() => buy(one.key)} />
          ))}
        </Rows>
      )}
      {!all && next.length > shown && <Button onPress={() => setAll(true)}>{t('De_ShowAll', next.length)}</Button>}
      <Card style={{ gap: 10 }}>
        <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
          <Txt bold>{t('De_YouHave')}</Txt>
          <Txt size="small" tone="muted">
            {t('De_Steps', owned.length, places)}
          </Txt>
        </View>
        {bought.length === 0 && (
          <Txt size="small" tone="muted">
            {t('De_NothingYet')}
          </Txt>
        )}
        {owned.map((key) => (
          <Own
            key={key}
            picture={<ItemPicture item={key} />}
            name={say(item(key).name, t.language)}
            onDrop={() => buy(key)}
          />
        ))}
        <Chooser
          label={t('De_OtherItem')}
          icon="plus"
          find={t('De_FindItem')}
          options={(search) =>
            itemsToAdd(run, search)
              .map((key) => ({
                key,
                name: say(item(key).name, t.language),
                hint: reasons[key]?.[t.language],
                picture: <ItemPicture item={key} />,
                after: <Gold value={item(key).cost} />,
              }))
              .sort((a, b) => a.name.localeCompare(b.name))
          }
          onChoose={buy}
        />
      </Card>
      {first.length > 0 && (
        <Card style={{ gap: 14 }}>
          <View style={{ gap: 2 }}>
            <Txt bold>{t('De_Start')}</Txt>
            <Txt size="small" tone="muted">
              {t('De_StartLead')}
            </Txt>
          </View>
          {first.map(({ key, into }) => (
            <Small
              key={key}
              item={key}
              note={into && t('De_Into', say(item(into).name, t.language))}
              onBuy={() => buy(key)}
            />
          ))}
        </Card>
      )}
      {swaps.length > 0 && (
        <Fold title={t('De_Swaps')}>
          {swaps.map(({ trouble, key }) => (
            <Small key={trouble} item={key} title={t(troubles[trouble])} onBuy={() => buy(key)} />
          ))}
        </Fold>
      )}
    </>
  );
}

function Row({ wanted, first, onBuy }: { wanted: Wanted; first: boolean; onBuy: () => void }) {
  const t = useText();
  const colors = useColors();
  const { key, cost, pay, from, instead, share, usual, by = [], stage } = wanted;
  const { name: called, event, parts } = item(key);
  const name = say(called, t.language);
  const until = say(stages[stage - 1]?.name ?? '', t.language);
  return (
    <View
      style={{ flexDirection: 'row', gap: 12, padding: 14, backgroundColor: first ? colors.surface2 : 'transparent' }}
    >
      <ItemPicture item={key} />
      <View style={{ flex: 1, gap: 6 }}>
        <Txt bold>{name}</Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
          <Gold value={pay} was={pay < cost ? cost : undefined} />
          {first && <Badge tone="good">{t('De_NowThis')}</Badge>}
          {event && <Badge tone="info">{t('De_Only')}</Badge>}
        </View>
        <Txt>{reasons[key]?.[t.language]}</Txt>
        {from.length > 0 && (
          <Txt size="small" tone="mint">
            {t('De_Saved', from.map((one) => say(item(one).name, t.language)).join(', '))}
          </Txt>
        )}
        {instead && (
          <Txt size="small" tone="mint">
            {t('De_Instead', say(item(instead).name, t.language))}
          </Txt>
        )}
        <Raised thing={wanted} />
        <Txt size="small" tone="muted">
          {by.length > 0 ? t('De_By', until) : t(usual === undefined ? 'De_Share' : 'De_ShareYours', share, until)}
        </Txt>
        {parts.length > 0 && (
          <Txt size="caption" tone="subtle">
            {parts.map((part) => say(part.name, t.language)).join(' + ')}
          </Txt>
        )}
      </View>
      <Have name={name} onPress={onBuy} />
    </View>
  );
}

function Small({ item: key, title, note, onBuy }: { item: string; title?: string; note?: string; onBuy: () => void }) {
  const t = useText();
  const name = say(item(key).name, t.language);
  return (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <ItemPicture item={key} />
      <View style={{ flex: 1, gap: 2 }}>
        {title && (
          <Txt size="small" tone="muted">
            {title}
          </Txt>
        )}
        <Txt bold>{name}</Txt>
        <Gold value={item(key).cost} />
        <Txt size="small" tone="muted">
          {reasons[key]?.[t.language]}
        </Txt>
        {note && (
          <Txt size="caption" tone="mint">
            {note}
          </Txt>
        )}
      </View>
      <Have name={name} onPress={onBuy} />
    </View>
  );
}
