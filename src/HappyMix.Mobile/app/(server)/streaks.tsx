import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { markStreakDay, type StreakCard, type StreakDay, unmarkStreakDay } from '@/api/generated';
import { everyText, markDay, streakParts } from '@/streaks/rules';
import { useChange } from '../../src/changes';
import { noon } from '../../src/format';
import { brandIcon } from '../../src/logos';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import { BackButton, Badge, Button, Card, Empty, Icon, IconButton, Loaded, Screen, Txt } from '../../src/ui';

/** One's own streaks: what they do every day, and when HappyMix reminds them of it. */
export default function Streaks() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.streaks);
  return (
    <Screen onRefresh={query.refetch}>
      <BackButton to="/more" />
      <Txt size="title">{t('Streaks_Title')}</Txt>
      <Txt tone="muted">{t('Streaks_Lead')}</Txt>
      <Loaded query={query}>
        {({ streaks, today, most }) => (
          <>
            <Button
              kind="primary"
              icon="plus"
              disabled={streaks.length >= most}
              onPress={() => router.push('/edit-streak')}
            >
              {t('Streaks_Add')}
            </Button>
            {streaks.length === 0 && <Empty title={t('Streaks_Empty')} body={t('Streaks_EmptyBody')} />}
            {streaks.map((streak) => (
              <Streak key={streak.id} streak={streak} today={today} />
            ))}
          </>
        )}
      </Loaded>
    </Screen>
  );
}

function Streak({ streak, today }: { streak: StreakCard; today: string }) {
  const t = useText();
  const colors = useColors();
  const { server, queries, format } = useServer();
  const mark = useChange<{ day: string; done: boolean }>({
    parts: streakParts,
    send: ({ day, done }) =>
      (done ? markStreakDay : unmarkStreakDay)({
        path: { guildId: server.id, id: streak.id, day },
        throwOnError: true,
      }),
    show: ({ day, done }, set) => set(queries.streaks, markDay(streak.id, day, done)),
  });
  const where =
    streak.target === 'channel'
      ? streak.channelName && `#${streak.channelName}`
      : t(streak.target === 'app' ? 'Streaks_App' : 'Streaks_Message');
  return (
    <Card style={{ gap: 14 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        {brandIcon(streak.name, { size: 26, color: streak.doneToday ? colors.mint : colors.warn }) ?? (
          <Icon name="flame" size={26} color={streak.doneToday ? colors.mint : colors.warn} />
        )}
        <View style={{ flex: 1 }}>
          <Txt size="heading">{streak.name}</Txt>
          <Txt tone="muted">{t.count('Streaks_Days', streak.days)}</Txt>
        </View>
        <IconButton
          icon="pencil"
          label={`${t('Streaks_Change')}: ${streak.name}`}
          onPress={() => router.push({ pathname: '/edit-streak', params: { id: streak.id } })}
        />
      </View>
      <View style={{ flexDirection: 'row', gap: 6 }}>
        {streak.week.map((day) => (
          <Day key={day.day} day={day} onPress={() => mark.mutate({ day: day.day, done: !day.done })} />
        ))}
      </View>
      {streak.enabled ? (
        <View>
          <Txt size="small" tone="muted">
            {[t('Streaks_From', format.minutes(streak.firstAt)), streak.every > 0 && t(everyText(streak.every)), where]
              .filter(Boolean)
              .join(' · ')}
          </Txt>
          {streak.target === 'channel' && !streak.channelName && (
            <Txt size="small" tone="warn">
              {t('Streaks_NoChannel')}
            </Txt>
          )}
        </View>
      ) : (
        <Badge>{t('Streaks_Off')}</Badge>
      )}
      <Button
        kind={streak.doneToday ? 'plain' : 'primary'}
        icon="check"
        selected={streak.doneToday}
        onPress={() => mark.mutate({ day: today, done: !streak.doneToday })}
      >
        {t(streak.doneToday ? 'Streaks_Done' : 'Streaks_MarkDone')}
      </Button>
    </Card>
  );
}

function Day({ day: { day, done, canMark }, onPress }: { day: StreakDay; onPress: () => void }) {
  const t = useText();
  const colors = useColors();
  const { format } = useServer();
  return (
    <Pressable
      accessibilityRole={canMark ? 'button' : 'image'}
      accessibilityLabel={t(done ? 'Streaks_DayDone' : 'Streaks_DayMissed', format.shortDate(noon(day)))}
      accessibilityState={canMark ? { selected: done } : undefined}
      disabled={!canMark}
      onPress={onPress}
      style={{
        flex: 1,
        minHeight: 56,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: canMark ? colors.borderStrong : done ? 'transparent' : colors.border,
        backgroundColor: done ? colors.mintTint : 'transparent',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 2,
      }}
    >
      <Txt size="caption" tone={done ? 'mint' : 'subtle'}>
        {format.shortWeekday(day)}
      </Txt>
      {done ? (
        <Icon name="check" size={16} color={colors.mint} />
      ) : (
        <Txt size="caption" tone="subtle">
          ·
        </Txt>
      )}
    </Pressable>
  );
}
