import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { buyExtraVotes, endVote, type PlanVote, type PlanVoteCoins } from '@/api/generated';
import { votesOnMaps } from '@/components/pictured';
import { nextChoice, winners } from '@/plan/choice';
import { optionLabel, useChange, useVote } from './changes';
import { MapBadge } from './logos';
import { useServer, useText } from './server';
import { useColors } from './theme';
import { Badge, Bar, Button, Card, Confirm, Icon, Txt } from './ui';

export function VoteCard({
  vote,
  ended = false,
  coins,
}: {
  vote: PlanVote;
  ended?: boolean;
  /** What extra votes cost here, where they are sold. */
  coins?: PlanVoteCoins | null;
}) {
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
  const maps = votesOnMaps(vote.options);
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
            {maps && <MapBadge name={option.label} />}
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
      {open && vote.coinVotes && coins && <Extra vote={vote} coins={coins} />}
      {!ended && vote.canEnd && <EndNow vote={vote} />}
    </Card>
  );
}

const parts = [['plan', 'votes'], ['home', 'needs'], ['groups'], ['navigation']];

function EndNow({ vote }: { vote: PlanVote }) {
  const t = useText();
  const { server } = useServer();
  const [asking, setAsking] = useState(false);
  const end = useChange({
    send: () => endVote({ path: { guildId: server.id, pollId: vote.pollId }, throwOnError: true }),
    done: () => t('Vote_DoneEnd'),
    after: () => setAsking(false),
    parts,
  });
  return (
    <>
      <Button kind="quiet" onPress={() => setAsking(true)}>
        {t('Vote_End')}
      </Button>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Vote_EndTitle')}
        body={`${vote.question}\n\n${t('Vote_EndBody')}`}
        action={t('Vote_End')}
        busy={end.isPending}
        onConfirm={() => end.mutate()}
      />
    </>
  );
}

/** Extra votes for coins. They can't be sold back, so the price is on the button. */
function Extra({ vote, coins }: { vote: PlanVote; coins: PlanVoteCoins }) {
  const t = useText();
  const { server } = useServer();
  const next = vote.extra + 1;
  const cost = coins.price * (next ** 2 - vote.extra ** 2);
  const buy = useChange({
    send: () =>
      buyExtraVotes({ path: { guildId: server.id, pollId: vote.pollId }, body: { extra: next }, throwOnError: true }),
    done: () => t('Vote_DoneExtra'),
    parts: [...parts, ['coins'], ['home', 'yours']],
  });
  return (
    <>
      <Txt size="small" tone="subtle">
        {`${vote.extra > 0 ? t.count('Vote_ExtraHave', vote.extra) : t('Vote_ExtraHint')} ${t.count('Vote_Balance', coins.balance)}`}
      </Txt>
      {vote.extra >= coins.maxExtra ? (
        <Badge>{t('Vote_ExtraMost')}</Badge>
      ) : (
        <Button
          icon="coin"
          busy={buy.isPending}
          disabled={vote.mine.length === 0 || cost > coins.balance}
          onPress={() => buy.mutate()}
        >
          {t.count('Vote_ExtraBuy', cost)}
        </Button>
      )}
    </>
  );
}
