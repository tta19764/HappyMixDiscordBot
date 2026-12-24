import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import type { HomeWeekBoard } from '@/api/generated';
import { boardNames, boardScore } from '@/home/words';
import { useServer, useText } from '../server';
import { Bar, Card, Txt } from '../ui';
import { Slider } from './Happening';
import { Section } from './Section';

/** The first places of this week. */
export function WeekBlock() {
  const t = useText();
  const { queries, person, format } = useServer();
  return (
    <Section<HomeWeekBoard[]>
      title="Block_week"
      link={['Week_Leaderboard', '/leaderboard']}
      query={useQuery(queries.week)}
      isEmpty={(data) => data.length === 0}
    >
      {(data) => (
        <Slider>
          {data.map((board) => {
            const best = Math.max(...board.top.map((rank) => rank.score), 1);
            return (
              <Card key={board.kind} style={{ width: 270, gap: 12 }}>
                <Txt size="caption" tone="muted">
                  {t(boardNames[board.kind])}
                </Txt>
                {board.top.map((rank) => (
                  <View key={rank.userId} style={{ gap: 5 }}>
                    <View style={{ flexDirection: 'row', gap: 8 }}>
                      <Txt size="small" bold={rank.isMe} lines={1} style={{ flex: 1 }}>
                        {rank.isMe ? t('You') : person(rank.userId).name}
                        {rank.place > 3 && `, ${t('Week_Place', rank.place)}`}
                      </Txt>
                      <Txt size="small">{boardScore(format, board, rank.score)}</Txt>
                    </View>
                    <Bar value={rank.score / best} good={rank.isMe} />
                  </View>
                ))}
              </Card>
            );
          })}
        </Slider>
      )}
    </Section>
  );
}
