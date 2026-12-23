import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { PlanVote } from '@/api/generated';
import { nextChoice, winners } from '@/plan/choice';
import { optionLabel, useVote } from './changes';
import { useServer, useText } from './server';
import { useColors } from './theme';
import { Badge, Bar, Button, Card, Icon, Txt } from './ui';

export function VoteCard({ vote, ended = false }: { vote: PlanVote; ended?: boolean }) {
  const t = useText();
  const colors = useColors();
  const { person, session, format } = useServer();
  const choose = useVote();
  const [names, setNames] = useState(false);
  const total = Math.max(
    1,
    vote.options.reduce((sum, option) => sum + option.votes, 0),
  );
  const best = winners(vote);
  const open = !ended && vote.canVote && !vote.inDiscord;
  return (
    <Card style={{ gap: 10 }}>
      <View style={{ flexDirection: 'row', gap: 8 }}>
        <Txt bold style={{ flex: 1 }}>
          {vote.question}
        </Txt>
        {!ended && (
          <Badge tone={Date.parse(vote.closesAt) - Date.now() < 3_600_000 ? 'warn' : 'plain'}>
            {format.left(vote.closesAt)}
          </Badge>
        )}
      </View>
      <Txt size="small" tone="subtle">
        {t(
          'Vote_WhoBy',
          vote.groupName ?? t('Vote_Everyone'),
          vote.creatorId === session.userId ? t('Vote_ByYou') : person(vote.creatorId).name,
        )}
        {open && ` ${t(vote.multiple ? 'Vote_Several' : 'Vote_One')}`}
      </Txt>
      {vote.options.map((option) => {
        const mine = vote.mine.includes(option.position);
        return (
          <Pressable
            key={option.position}
            disabled={!open}
            accessibilityRole={open ? (vote.multiple ? 'checkbox' : 'radio') : undefined}
            accessibilityState={{ checked: mine }}
            onPress={() => choose({ vote, positions: nextChoice(vote, option.position) })}
            style={({ pressed }) => ({
              flexDirection: 'row',
              alignItems: 'center',
              gap: 10,
              minHeight: 48,
              padding: 10,
              borderRadius: 8,
              borderWidth: 1,
              borderColor: mine ? colors.mint : colors.border,
              backgroundColor: pressed ? colors.surface2 : 'transparent',
            })}
          >
            {option.imageUrl && (
              <Image source={option.imageUrl} style={{ width: 36, height: 48, borderRadius: 4 }} accessible={false} />
            )}
            <View style={{ flex: 1, gap: 6 }}>
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <Txt style={{ flex: 1 }}>{optionLabel(t, vote, option)}</Txt>
                {mine && <Icon name="check" size={16} color={colors.mint} />}
                <Txt bold>{option.votes}</Txt>
              </View>
              <Bar value={option.votes / total} good={mine || best.includes(option)} />
              {names && option.voters.length > 0 && (
                <Txt size="caption" tone="muted">
                  {option.voters.map((id) => person(id).name).join(', ')}
                </Txt>
              )}
            </View>
          </Pressable>
        );
      })}
      <Button kind="quiet" onPress={() => setNames(!names)}>
        {vote.audience ? t('Needs_VotedOf', vote.voters, vote.audience) : t.count('Needs_Voted', vote.voters)}
      </Button>
      {vote.inDiscord && !ended && vote.discordUrl && (
        <Button icon="external" onPress={() => void WebBrowser.openBrowserAsync(vote.discordUrl ?? '')}>
          {t('Vote_InDiscord')}
        </Button>
      )}
    </Card>
  );
}
