import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { changeLook, type LookKind, type LooksPage, type LookTile, rentLook } from '@/api/generated';
import { kinds, lookText, nothing } from '@/looks/kinds';
import { asSeen } from '@/people/card';
import { useChange } from '../../src/changes';
import { BadgeIcon, Effect, Worn } from '../../src/looks';
import { MiniCard } from '../../src/profile/CardHead';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Bar,
  Button,
  Empty,
  IconButton,
  Loaded,
  PersonName,
  Picture,
  Screen,
  Toggle,
  Txt,
} from '../../src/ui';

const parts = [['coins'], ['home', 'yours'], ['navigation'], ['people'], ['looks']];

/** Looks to try on for free and to rent by the week. */
export default function Looks() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.looks);
  const [tried, setTried] = useState<Partial<Record<LookKind, string>>>({});
  const picked = query.data?.looks.filter(({ id, kind }) => tried[kind] === id) ?? [];
  const press = ({ id, kind }: LookTile) => setTried({ ...tried, [kind]: tried[kind] === id ? undefined : id });
  const stop = () => setTried({});
  const [only] = picked;
  const balance = query.data?.balance ?? 0;
  return (
    <Screen
      onRefresh={query.refetch}
      footer={
        picked.length > 1 ? (
          <PickedAll looks={picked} balance={balance} close={stop} />
        ) : (
          only && <Picked key={only.id} look={only} balance={balance} close={stop} />
        )
      }
    >
      <BackButton to="/coins" />
      <Txt size="title">{t('Looks_Tab')}</Txt>
      <Loaded query={query}>
        {(page) =>
          page.enabled ? (
            <Wardrobe page={page} tried={tried} press={press} />
          ) : (
            <Empty title={t('Looks_OffTitle')} body={t(server.administrator ? 'Looks_OffAdmin' : 'Coin_OffBody')} />
          )
        }
      </Loaded>
    </Screen>
  );
}

function Wardrobe({
  page,
  tried,
  press,
}: {
  page: LooksPage;
  tried: Partial<Record<LookKind, string>>;
  press: (look: LookTile) => void;
}) {
  const t = useText();
  const { session, queries, format } = useServer();
  const { data: card } = useQuery(queries.card(session.userId));
  const seen = { ...nothing };
  for (const { mine, kind, id } of page.looks) if (mine?.worn) seen[kind] = id;
  for (const kind of kinds) seen[kind] = tried[kind] ?? seen[kind];
  const groups = [
    ...kinds.map((kind) => ({
      key: kind as string,
      title: t(`Looks_Kind_${kind}`),
      hint: t(`Looks_Kind_${kind}_Hint`),
      looks: page.looks.filter((look) => look.kind === kind && !look.earned),
    })),
    {
      key: 'earned',
      title: t('Looks_Earned'),
      hint: t('Looks_EarnedHint'),
      looks: page.looks.filter((look) => look.earned),
    },
  ];
  return (
    <>
      <Txt tone="muted">{t('Looks_Lead')}</Txt>
      <Txt size="small" tone="subtle">
        {`${t('Coin_Balance')}: ${format.number(page.balance)}`}
      </Txt>
      {page.free && <Txt size="small">{t('Looks_AdminsFree')}</Txt>}
      <Txt size="small" tone="subtle">
        {t('Looks_Preview')}
      </Txt>
      {card && (
        <Worn value={(id) => (id === session.userId ? seen : null)}>
          <MiniCard card={card.mine ? asSeen(card, card.mine) : card} />
        </Worn>
      )}
      {groups.map(
        ({ key, title, hint, looks }) =>
          looks.length > 0 && (
            <View key={key} style={{ gap: 10 }}>
              <View>
                <Txt size="heading">{title}</Txt>
                <Txt size="small" tone="subtle">
                  {hint}
                </Txt>
              </View>
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {looks.map((look) => (
                  <Tile key={look.id} look={look} chosen={tried[look.kind] === look.id} onPress={() => press(look)} />
                ))}
                {looks.length % 2 === 1 && <View style={{ flexBasis: '45%', flexGrow: 1 }} />}
              </View>
            </View>
          ),
      )}
    </>
  );
}

function Tile({ look, chosen, onPress }: { look: LookTile; chosen: boolean; onPress: () => void }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  const { mine, earned } = look;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: chosen }}
      onPress={onPress}
      style={{
        flexBasis: '45%',
        flexGrow: 1,
        gap: 8,
        padding: 8,
        borderRadius: 12,
        borderWidth: 2,
        borderColor: chosen ? colors.brand : mine ? colors.mint : colors.border,
        backgroundColor: colors.surface,
      }}
    >
      <Sample look={look} />
      <Txt size="small" bold lines={1}>
        {t(lookText(look.id))}
      </Txt>
      {mine ? (
        <Badge tone="good">{t(mine.worn ? 'Looks_Worn' : 'Looks_Yours')}</Badge>
      ) : (
        <Txt size="small" tone="muted">
          {earned
            ? t('Looks_Progress', format.number(Math.min(earned.done, earned.goal)), format.number(earned.goal))
            : look.price > 0
              ? t.count('Coins', look.price)
              : t('Looks_Free')}
        </Txt>
      )}
      {earned && !mine && <Bar value={earned.done / earned.goal} good />}
      {earned && (
        <Txt size="caption" tone="subtle">
          {t(`Feat_${earned.feat}`)}
        </Txt>
      )}
    </Pressable>
  );
}

/** What a look is like, on one's own picture and name. */
function Sample({ look: { id, kind } }: { look: LookTile }) {
  const colors = useColors();
  const { session, person } = useServer();
  const { name, avatarUrl } = person(session.userId);
  return (
    <Worn value={() => ({ ...nothing, [kind]: id })}>
      <View
        importantForAccessibility="no-hide-descendants"
        style={{
          height: 84,
          paddingHorizontal: 8,
          borderRadius: 8,
          overflow: 'hidden',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface2,
        }}
      >
        {kind === 'frame' ? (
          <Picture id={session.userId} name={name} url={avatarUrl} size={52} />
        ) : kind === 'badge' ? (
          <BadgeIcon look={id} size={36} />
        ) : kind === 'effect' ? (
          <Effect look={id} />
        ) : (
          <PersonName id={session.userId} size="heading" />
        )}
      </View>
    </Worn>
  );
}

function Bottom({ title, note, close }: { title: string; note?: string; close: () => void }) {
  const t = useText();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <View style={{ flex: 1 }}>
        <Txt bold>{title}</Txt>
        {note && (
          <Txt size="small" tone="muted">
            {note}
          </Txt>
        )}
      </View>
      <IconButton icon="close" label={t('Looks_StopTrying')} onPress={close} />
    </View>
  );
}

/** All the looks being tried on, put on or rented together. */
function PickedAll({ looks, balance, close }: { looks: LookTile[]; balance: number; close: () => void }) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id };
  const toRent = looks.filter(({ mine }) => !mine);
  const early = toRent.some(({ earned }) => earned);
  const price = toRent.reduce((sum, look) => sum + look.price, 0);
  const missing = price - balance;
  const allOn = looks.every(({ mine }) => mine?.worn);
  const wear = useChange({
    parts,
    // One after another: each rent looks at the coins the one before it left.
    send: async () => {
      for (const { id, mine } of looks)
        if (!mine) await rentLook({ path, body: { lookId: id }, throwOnError: true });
        else if (mine.worn === allOn)
          await changeLook({
            path: { ...path, rentalId: mine.id },
            body: { renews: mine.renews, worn: !allOn },
            throwOnError: true,
          });
    },
    done: () => t(allOn ? 'Looks_AllOff' : 'Looks_AllOn'),
    after: close,
  });
  return (
    <>
      <Bottom
        title={t.count('Looks_Picked', looks.length)}
        note={
          toRent.length === 0
            ? undefined
            : early
              ? t('Looks_NotEarned')
              : price === 0
                ? t('Looks_FreeForYou')
                : missing > 0
                  ? t('Looks_Missing', t.count('Coins', missing))
                  : t('Looks_AWeek', t.count('Coins', price))
        }
        close={close}
      />
      <Button
        kind={allOn ? 'plain' : 'primary'}
        busy={wear.isPending}
        disabled={early || (price > 0 && missing > 0)}
        onPress={() => wear.mutate()}
      >
        {allOn ? t('Looks_TakeOffAll') : price > 0 ? t('Looks_RentAll', t.count('Coins', price)) : t('Looks_PutOnAll')}
      </Button>
    </>
  );
}

/** What can be done with the only look being tried on. */
function Picked({ look, balance, close }: { look: LookTile; balance: number; close: () => void }) {
  const t = useText();
  const { server, format, person } = useServer();
  const { mine, price, earned } = look;
  const name = t(lookText(look.id));
  const path = { guildId: server.id };
  const rent = useChange({
    parts,
    send: () => rentLook({ path, body: { lookId: look.id }, throwOnError: true }),
    done: () => t('Looks_Rented', name),
  });
  const change = useChange<{ renews?: boolean; worn?: boolean }>({
    parts,
    send: (now) =>
      changeLook({
        path: { ...path, rentalId: mine?.id ?? 0 },
        body: { renews: now.renews ?? mine?.renews ?? false, worn: now.worn ?? mine?.worn ?? false },
        throwOnError: true,
      }),
  });
  const until = mine?.paidUntil && format.dayMonth(mine.paidUntil);
  const missing = price - balance;
  const note = mine
    ? [
        mine.givenBy && t('Looks_Present', person(mine.givenBy).name),
        until
          ? t(mine.renews ? (price > 0 ? 'Looks_RenewsOn' : 'Looks_RenewsFree') : 'Looks_EndsOn', until)
          : t('Looks_ForGood'),
      ]
        .filter(Boolean)
        .join(' ')
    : earned
      ? `${t(`Feat_${earned.feat}`)}: ${t('Looks_Progress', format.number(Math.min(earned.done, earned.goal)), format.number(earned.goal))}`
      : price === 0
        ? t('Looks_FreeForYou')
        : missing > 0
          ? t('Looks_Missing', t.count('Coins', missing))
          : t('Looks_AWeek', t.count('Coins', price));
  return (
    <>
      <Bottom title={name} note={note} close={close} />
      {mine?.paidUntil && !mine.givenBy && (
        <Toggle
          label={t('Looks_Renews')}
          value={mine.renews}
          disabled={change.isPending}
          onChange={(renews) => change.mutate({ renews })}
        />
      )}
      {mine ? (
        <Button
          kind={mine.worn ? 'plain' : 'primary'}
          busy={change.isPending}
          onPress={() => change.mutate({ worn: !mine.worn })}
        >
          {t(mine.worn ? 'Looks_TakeOff' : 'Looks_PutOn')}
        </Button>
      ) : earned ? (
        <Badge>{t('Looks_NotYet')}</Badge>
      ) : (
        <Button kind="primary" busy={rent.isPending} disabled={missing > 0} onPress={() => rent.mutate()}>
          {price > 0 ? t('Looks_Rent', t.count('Coins', price)) : t('Looks_TakeFree')}
        </Button>
      )}
    </>
  );
}
