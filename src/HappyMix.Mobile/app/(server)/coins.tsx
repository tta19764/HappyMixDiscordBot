import { useQuery } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import {
  appealPenalty,
  type BetState,
  type CoinLine,
  type CoinPeriod,
  type CoinsPage,
  type MyBet,
  rentRole,
  type ShopShelf,
  stopRental,
} from '@/api/generated';
import { icons, kinds } from '@/coins/kinds';
import { useChange } from '../../src/changes';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Badge,
  Bar,
  Button,
  Card,
  Confirm,
  Empty,
  Facts,
  Icon,
  Loaded,
  PersonRow,
  Rows,
  Screen,
  Section,
  Segments,
  type Tone,
  Txt,
} from '../../src/ui';

const tabs = { mine: 'Coin_Tab_mine', shop: 'Coin_Tab_shop', bets: 'Coin_Tab_bets', board: 'Coin_Tab_board' } as const;
type Tab = keyof typeof tabs;
const parts = [['coins'], ['home', 'yours'], ['navigation']];

export default function Coins() {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.coins);
  const { tab: asked } = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<Tab>(asked && asked in tabs ? (asked as Tab) : 'mine');
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Coins_Title')}</Txt>
      <Loaded query={query}>
        {(coins) =>
          coins.enabled ? (
            <>
              <Purse coins={coins} />
              <Segments
                value={tab}
                onChange={setTab}
                options={(Object.keys(tabs) as Tab[]).map((value) => ({ value, label: t(tabs[value]) }))}
              />
              {tab === 'mine' && (
                <>
                  <Earning coins={coins} />
                  <History lines={coins.history} appealDays={coins.appealDays} />
                </>
              )}
              {tab === 'shop' && <Shop coins={coins} />}
              {tab === 'bets' && <Bets bets={coins.bets} />}
              {tab === 'board' && <Board />}
            </>
          ) : (
            <Empty title={t('Coin_Off')} body={t(server.administrator ? 'Coin_OffAdmin' : 'Coin_OffBody')} />
          )
        }
      </Loaded>
    </Screen>
  );
}

function Purse({ coins }: { coins: CoinsPage }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  return (
    <Card style={{ gap: 12 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14 }}>
        <Icon name="coin" size={34} color={colors.warn} />
        <View>
          <Txt size="small" tone="muted">
            {t('Coin_Balance')}
          </Txt>
          <Txt size="title">{format.number(coins.balance)}</Txt>
        </View>
      </View>
      <Facts
        facts={[
          [t('Coin_EarnedWeek'), format.signed(coins.earnedWeek)],
          [t('Coin_SpentWeek'), format.number(coins.spentWeek)],
          [t('Coin_Place'), coins.place !== null && `#${coins.place}`],
        ]}
      />
    </Card>
  );
}

/** What pays, and how far today is. */
function Earning({ coins: { earning } }: { coins: CoinsPage }) {
  const t = useText();
  const { format } = useServer();
  const { voicePerHour, perMessage, messagesPerDay, messagesToday, voiceSecondsToday, weeklyTitle } = earning;
  const messages = perMessage > 0 && messagesPerDay > 0;
  return (
    <Section title={t('Coin_Earn')}>
      {voicePerHour === 0 && !messages && weeklyTitle === 0 && <Txt tone="muted">{t('Coin_EarnNothing')}</Txt>}
      {voicePerHour > 0 && (
        <View>
          <Txt>{t('Coin_EarnVoice', t.count('Coins', voicePerHour))}</Txt>
          <Txt size="small" tone="muted">
            {t('Coin_TodayVoice', format.seconds(voiceSecondsToday))}
          </Txt>
        </View>
      )}
      {messages && (
        <View style={{ gap: 4 }}>
          <Txt>{t('Coin_EarnMessage', t.count('Coins', perMessage))}</Txt>
          <Txt size="small" tone="muted">
            {t('Coin_TodayMessages', messagesToday, messagesPerDay)}
          </Txt>
          <Bar value={messagesToday / messagesPerDay} good />
        </View>
      )}
      {weeklyTitle > 0 && (
        <View>
          <Txt>{t('Coin_EarnTitle', t.count('Coins', weeklyTitle))}</Txt>
          <Txt size="small" tone="muted">
            {t('Coin_EarnTitleHint')}
          </Txt>
        </View>
      )}
    </Section>
  );
}

const step = 25;

function History({ lines, appealDays }: { lines: CoinLine[]; appealDays: number }) {
  const t = useText();
  const colors = useColors();
  const { server, person, format } = useServer();
  const [shown, setShown] = useState(step);
  const [asked, setAsked] = useState<CoinLine>();
  const appeal = useChange<CoinLine>({
    send: ({ id }) => appealPenalty({ path: { guildId: server.id }, body: { entryId: id }, throwOnError: true }),
    done: () => t('Coin_Appealed'),
    after: () => setAsked(undefined),
    parts: [...parts, ['plan', 'votes']],
  });
  if (lines.length === 0) return <Empty title={t('Coin_NoHistory')} body={t('Coin_NoHistoryBody')} />;
  const about = (line: CoinLine) =>
    line.kind === 'look' && line.note
      ? t(`Look_${line.note.replace('-', '_')}` as TextKey)
      : line.kind === 'title' && line.note
        ? t(`Title_${line.note}_week` as TextKey)
        : line.note;
  return (
    <>
      <Txt size="heading">{t('Coin_History')}</Txt>
      <Rows>
        {lines.slice(0, shown).map((line) => (
          <View key={line.id} style={{ padding: 14, gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 12, alignItems: 'center' }}>
              <Icon name={icons[line.kind] ?? 'coin'} size={18} color={colors.subtle} />
              <View style={{ flex: 1 }}>
                <Txt>{t(kinds[line.kind as keyof typeof kinds] ?? 'Coin_Kind_adjust')}</Txt>
                <Txt size="small" tone="subtle">
                  {[about(line), line.by && t('Coin_By', person(line.by).name), format.ago(line.at)]
                    .filter(Boolean)
                    .join(' · ')}
                </Txt>
              </View>
              <Txt bold tone={line.amount > 0 ? 'mint' : 'text'}>
                {format.signed(line.amount)}
              </Txt>
            </View>
            {line.appeal === 'possible' ? (
              <Button onPress={() => setAsked(line)}>{t('Coin_Appeal')}</Button>
            ) : (
              line.appeal && (
                <Badge tone={line.appeal === 'overturned' ? 'good' : line.appeal === 'open' ? 'info' : 'plain'}>
                  {t(`Coin_Appeal_${line.appeal}`)}
                </Badge>
              )
            )}
          </View>
        ))}
      </Rows>
      {lines.length > shown && <Button onPress={() => setShown(shown + step)}>{t('Mg_More')}</Button>}
      {asked && (
        <Confirm
          open
          close={() => setAsked(undefined)}
          title={t('Coin_AppealAsk')}
          body={[
            t('Coin_AppealBody'),
            t('Coin_AppealRisk', t.count('Coins', -asked.amount)),
            t('Coin_AppealOnce', appealDays),
          ].join('\n\n')}
          action={t('Coin_Appeal')}
          busy={appeal.isPending}
          onConfirm={() => appeal.mutate(asked)}
        />
      )}
    </>
  );
}

function Shop({ coins }: { coins: CoinsPage }) {
  const t = useText();
  const { server, format } = useServer();
  const [stopping, setStopping] = useState<ShopShelf>();
  const rent = useChange<ShopShelf>({
    send: ({ roleId }) => rentRole({ path: { guildId: server.id }, body: { roleId }, throwOnError: true }),
    done: ({ name }) => t('Coin_Rented', name ?? ''),
    parts,
  });
  const stop = useChange<ShopShelf>({
    send: ({ mine }) => stopRental({ path: { guildId: server.id, rentalId: mine?.id ?? 0 }, throwOnError: true }),
    done: () => t('Coin_Stopped'),
    after: () => setStopping(undefined),
    parts,
  });
  return (
    <>
      {coins.shop.length === 0 ? (
        <Empty
          title={t('Coin_ShopEmpty')}
          body={t(server.administrator ? 'Coin_ShopEmptyAdmin' : 'Coin_ShopEmptyBody')}
        />
      ) : (
        <Txt tone="muted">{t('Coin_ShopLead')}</Txt>
      )}
      {coins.shop.map((item) => {
        const { mine, pricePerHour } = item;
        const hours = Math.floor(coins.balance / pricePerHour);
        return (
          <Card key={item.roleId} style={{ gap: 10 }}>
            <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
              <Txt size="heading" style={[{ flex: 1 }, item.color ? { color: item.color } : undefined]}>
                {item.name ?? t('Coin_GoneRole')}
              </Txt>
              {mine && <Badge tone="good">{t('Coin_Yours')}</Badge>}
            </View>
            <Txt size="small" tone="muted">
              {[
                t('Coin_AnHour', t.count('Coins', pricePerHour)),
                item.renters > 0 && t.count('Coin_Renters', item.renters),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
            <Txt size="small" tone="subtle">
              {mine
                ? t('Coin_NextHour', format.time(mine.paidUntil))
                : !item.canGive
                  ? t('Coin_CantGive')
                  : hours > 0
                    ? t.count('Coin_Lasts', hours)
                    : t('Coin_Missing', t.count('Coins', pricePerHour - coins.balance))}
            </Txt>
            {mine ? (
              <Button onPress={() => setStopping(item)}>{t('Coin_Stop')}</Button>
            ) : (
              <Button
                kind="primary"
                busy={rent.isPending && rent.variables === item}
                disabled={!item.canGive || hours <= 0 || rent.isPending}
                onPress={() => rent.mutate(item)}
              >
                {t('Coin_RentFor', t.count('Coins', pricePerHour))}
              </Button>
            )}
          </Card>
        );
      })}
      <Button icon="star" onPress={() => router.push('/looks')}>
        {t('Looks_Tab')}
      </Button>
      {stopping && (
        <Confirm
          open
          close={() => setStopping(undefined)}
          title={t('Coin_StopAsk', stopping.name ?? t('Coin_GoneRole'))}
          body={t('Coin_StopBody')}
          action={t('Coin_Stop')}
          busy={stop.isPending}
          onConfirm={() => stop.mutate(stopping)}
        />
      )}
    </>
  );
}

const tones: Record<BetState, Tone> = { open: 'info', won: 'good', lost: 'plain', refunded: 'plain' };

/** One's bets on esports series, the open ones first. */
function Bets({ bets }: { bets: MyBet[] }) {
  const t = useText();
  const { format } = useServer();
  if (bets.length === 0) return <Empty title={t('Coin_NoBets')} body={t('Coin_BetsLead')} />;
  return (
    <Rows>
      {[...bets]
        .sort((one, other) => Number(other.state === 'open') - Number(one.state === 'open'))
        .map(({ id, match, amount, team, pays, payout, state, beginsAt, at }) => (
          <View key={id} style={{ padding: 14, gap: 4 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Txt bold style={{ flex: 1 }}>
                {match}
              </Txt>
              <Badge tone={tones[state]}>{t(`Coin_Bet_${state}`)}</Badge>
            </View>
            <Txt size="small" tone="muted">
              {`${t('Coin_BetOn', t.count('Coins', amount), team)}${pays === null ? '' : ` · ×${format.number(pays, 2)}`}`}
            </Txt>
            <Txt size="small" tone="subtle">
              {[
                format.moment(beginsAt ?? at),
                payout !== null &&
                  (state === 'open'
                    ? t('Coin_BetWouldPay', format.number(payout))
                    : format.signed(state === 'refunded' ? 0 : payout - amount)),
              ]
                .filter(Boolean)
                .join(' · ')}
            </Txt>
          </View>
        ))}
    </Rows>
  );
}

/** Who earned the most this week, or has the most. */
function Board() {
  const t = useText();
  const { queries, format } = useServer();
  const [period, setPeriod] = useState<CoinPeriod>('week');
  return (
    <>
      <Segments
        value={period}
        onChange={setPeriod}
        options={[
          { value: 'week', label: t('Coin_BoardWeek') },
          { value: 'all', label: t('Coin_BoardAll') },
        ]}
      />
      <Loaded query={useQuery(queries.coinBoard(period))}>
        {(places) =>
          places.length === 0 ? (
            <Empty title={t('Coin_BoardEmpty')} />
          ) : (
            <Rows>
              {places.map(({ userId, coins }, index) => (
                <View
                  key={userId}
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: 8,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                  }}
                >
                  <Txt bold tone={index === 0 ? 'warn' : 'subtle'} style={{ width: 28, textAlign: 'center' }}>
                    {index + 1}
                  </Txt>
                  <View style={{ flex: 1 }}>
                    <PersonRow id={userId}>
                      <Txt bold>{format.number(coins)}</Txt>
                    </PersonRow>
                  </View>
                </View>
              ))}
            </Rows>
          )
        }
      </Loaded>
    </>
  );
}
