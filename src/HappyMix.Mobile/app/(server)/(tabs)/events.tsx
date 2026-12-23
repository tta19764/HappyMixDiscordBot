import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { PlanEvent } from '@/api/generated';
import { useEventAnswer } from '../../../src/changes';
import { GoingButtons } from '../../../src/GoingButtons';
import { useServer, useText } from '../../../src/server';
import { useSettings } from '../../../src/session';
import type { TextKey } from '../../../src/text';
import { Avatars, Badge, Button, Card, Empty, Loaded, Screen, Segments, Txt } from '../../../src/ui';

const labels = {
  all: 'Ev_All',
  waiting: 'Ev_Waiting',
  going: 'Ev_ImGoing',
  mine: 'Ev_IOrganize',
} as const satisfies Record<string, TextKey>;
type Filter = keyof typeof labels;
const matches: Record<Filter, (event: PlanEvent) => boolean> = {
  all: () => true,
  waiting: (event) => event.mine === null && event.status !== 'canceled',
  going: (event) => event.mine === true,
  mine: (event) => event.isOrganizer,
};

export default function Events() {
  const t = useText();
  const { site } = useSettings();
  const { server, queries, format } = useServer();
  const query = useQuery(queries.events);
  const [filter, setFilter] = useState<Filter>('all');
  return (
    <Screen onRefresh={query.refetch}>
      <Txt size="title">{t('Events')}</Txt>
      <Segments
        value={filter}
        onChange={setFilter}
        options={(Object.keys(labels) as Filter[]).map((value) => ({ value, label: t(labels[value]) }))}
      />
      <Loaded query={query}>
        {(events) => {
          const shown = events.filter(matches[filter]);
          if (shown.length === 0) return <Empty title={t(events.length === 0 ? 'Ev_EmptyTitle' : 'Ev_NothingTitle')} />;
          return shown.map((event, index) => {
            const day = format.dateOf(event.start);
            const previous = shown[index - 1];
            return (
              <View key={event.eventId + event.date} style={{ gap: 10 }}>
                {(!previous || format.dateOf(previous.start) !== day) && (
                  <Txt size="heading">{format.day(event.start)}</Txt>
                )}
                <EventCard event={event} />
              </View>
            );
          });
        }}
      </Loaded>
      <Button
        icon="external"
        onPress={() => void WebBrowser.openBrowserAsync(`${site}/app/servers/${server.id}/events/new`)}
      >
        {`${t('Action_NewEvent')}: ${t('Mobile_OpenSite').toLocaleLowerCase()}`}
      </Button>
    </Screen>
  );
}

function EventCard({ event }: { event: PlanEvent }) {
  const t = useText();
  const { format } = useServer();
  const answer = useEventAnswer();
  const { eventId, date, title, mine } = event;
  const canceled = event.status === 'canceled';
  return (
    <Card style={{ gap: 12 }}>
      <Pressable
        accessibilityRole="link"
        style={{ gap: 6 }}
        onPress={() => router.push({ pathname: '/event/[id]', params: { id: eventId, date } })}
      >
        <View style={{ flexDirection: 'row', gap: 8, justifyContent: 'space-between' }}>
          <Txt bold style={{ flex: 1, textDecorationLine: canceled ? 'line-through' : 'none' }}>
            {title}
          </Txt>
          {canceled ? (
            <Badge tone="bad">{t('Ev_Canceled')}</Badge>
          ) : (
            event.status === 'confirmed' && <Badge tone="good">{t('Ev_Confirmed')}</Badge>
          )}
        </View>
        <Txt size="small" tone="muted">
          {[`${format.time(event.start)}–${format.time(event.end)}`, event.groupName].filter(Boolean).join(', ')}
        </Txt>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
          <Avatars ids={event.going} />
          <Txt size="small" tone="muted">
            {t('Ev_GoingOf', event.going.length, event.invited)}
          </Txt>
        </View>
      </Pressable>
      {event.isOrganizer ? (
        <Txt size="small" tone="subtle">
          {t('Ev_YouOrganize')}
        </Txt>
      ) : (
        !canceled && (
          <GoingButtons mine={mine} onAnswer={(going) => answer({ eventId, date, title, going, before: mine })} />
        )
      )}
    </Card>
  );
}
