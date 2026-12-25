import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { addVisit, type PlaceCard, type PlaceInput, saveVisit, type VisitCard, type VisitInput } from '@/api/generated';
import {
  digitsOf,
  goodVisit,
  groupText,
  kindText,
  mostName,
  mostReview,
  mostWith,
  newVisit,
  placeGroups,
  placeParts,
  priceSigns,
  prices,
  sentVisit,
  starsText,
  visitOf,
} from '@/places/rules';
import { useChange } from '../changes';
import { DateField } from '../MonthGrid';
import { PeoplePicker, Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Input, Sheet, Txt } from '../ui';

/** "$$" with the signs up to four faint after it. */
export function Price({ price }: { price: number }) {
  const t = useText();
  const colors = useColors();
  return (
    <Text accessibilityLabel={t('Places_PriceOf', price)}>
      {priceSigns(price)}
      {/* Android ignores the opacity of a part of a text, so the rest has a fainter color. */}
      <Text style={{ color: `${colors.subtle}59` }}>{priceSigns(prices.length - price)}</Text>
    </Text>
  );
}

export function Stars({ stars, number }: { stars: number; number?: boolean }) {
  const t = useText();
  const { format } = useServer();
  const shown = format.number(stars, digitsOf(stars));
  return (
    <View accessible accessibilityLabel={t('Places_StarsOf', shown)}>
      <Txt size="small" tone="warn">
        {starsText(stars)}
        {number ? ` ${shown}` : ''}
      </Txt>
    </View>
  );
}

type About = Pick<PlaceInput, 'name' | 'kind' | 'price'>;

/** The name, the type and the price of a place. */
export function PlaceFields({ value, onChange }: { value: About; onChange: (value: About) => void }) {
  const t = useText();
  return (
    <>
      <Input
        label={t('Places_Name')}
        value={value.name}
        onChangeText={(name) => onChange({ ...value, name })}
        maxLength={mostName}
      />
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Select
          label={t('Places_Kind')}
          value={value.kind}
          options={placeGroups.flatMap(({ group, kinds }) =>
            kinds.map((kind) => ({ value: kind, label: t(kindText(kind)), group: t(groupText(group)) })),
          )}
          onChange={(kind) => onChange({ ...value, kind })}
        />
        <Select
          label={t('Places_Price')}
          value={String(value.price ?? '')}
          options={[
            { value: '', label: `${t('Places_Price')}: ${t('Places_NoPrice')}` },
            ...prices.map((price) => ({ value: String(price), label: priceSigns(price) })),
          ]}
          onChange={(price) => onChange({ ...value, price: Number(price) || null })}
        />
      </View>
    </>
  );
}

/** Stars, the day, the review and who was there too. */
export function VisitFields({ value, onChange }: { value: VisitInput; onChange: (value: VisitInput) => void }) {
  const t = useText();
  const [people, setPeople] = useState(false);
  const count = value.with?.length ?? 0;
  return (
    <>
      <View style={{ gap: 4 }}>
        <Txt size="small" bold>
          {t('Places_Stars')}
        </Txt>
        <View style={{ flexDirection: 'row' }}>
          {[1, 2, 3, 4, 5].map((stars) => (
            <Pressable
              key={stars}
              accessibilityRole="button"
              accessibilityLabel={t('Places_StarsOf', stars)}
              accessibilityState={{ selected: value.stars === stars }}
              onPress={() => onChange({ ...value, stars })}
              style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}
            >
              <Txt tone="warn" style={{ fontSize: 30, lineHeight: 38 }}>
                {stars <= value.stars ? '★' : '☆'}
              </Txt>
            </Pressable>
          ))}
        </View>
      </View>
      <DateField label={t('Places_Day')} value={value.day} onChange={(day) => onChange({ ...value, day })} />
      <Input
        label={t('Places_Review')}
        value={value.text ?? ''}
        onChangeText={(text) => onChange({ ...value, text })}
        maxLength={mostReview}
        multiline
        style={{ minHeight: 96 }}
      />
      <Button icon="groups" selected={count > 0} onPress={() => setPeople(!people)}>
        {`${t('Places_With')}${count ? ` · ${count}` : ''}`}
      </Button>
      {people && (
        <PeoplePicker
          value={value.with ?? []}
          max={mostWith}
          onChange={(members) => onChange({ ...value, with: members })}
        />
      )}
    </>
  );
}

/** One's own visit to a place: a new one, or one to change. */
export function EditVisit({ place, visit, close }: { place: PlaceCard; visit?: VisitCard; close: () => void }) {
  const t = useText();
  const { server, format } = useServer();
  const [value, setValue] = useState(() => (visit ? visitOf(visit) : newVisit(format.dateOf(new Date()))));
  const save = useChange({
    parts: placeParts,
    send: () => {
      const body = sentVisit(value);
      return visit
        ? saveVisit({ path: { guildId: server.id, id: visit.id }, body, throwOnError: true })
        : addVisit({ path: { guildId: server.id, id: place.id }, body, throwOnError: true });
    },
    done: () => t('Places_Saved'),
    after: close,
  });
  return (
    <Sheet open close={close} title={t(visit ? 'Places_ChangeVisit' : 'Places_AddVisit')}>
      <Txt tone="muted">{place.name}</Txt>
      <VisitFields value={value} onChange={setValue} />
      <Button kind="primary" busy={save.isPending} disabled={!goodVisit(value)} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
    </Sheet>
  );
}
