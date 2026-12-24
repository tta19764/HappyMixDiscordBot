import { type MemberChoices, type MemberChoicesList, setMemberPlay, setMemberStats } from '@/api/generated';
import { Confirm, Toggle } from '@/groups/parts';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

const problems: Record<NonNullable<MemberChoices['problem']>, TextKey> = {
  turnedOff: 'Mem_WhyOff',
  discordOff: 'Mem_WhyDiscord',
  hidden: 'Mem_WhyHidden',
  unknown: 'Mem_WhyUnknown',
};

type Play = Pick<MemberChoices, 'showsPlay' | 'usesSteam' | 'usesDiscord'>;
type Choices = ReturnType<typeof useChoices>;

/** Changes what a member shows, for them. */
export function useChoices(member: MemberChoices) {
  const t = useText();
  const { server, queries, person } = useServer();
  const { name } = person(member.userId);
  const path = { guildId: server.id, memberId: member.userId };
  const refresh = [['settings', 'members'], ['home']];
  const before: Play = { showsPlay: member.showsPlay, usesSteam: member.usesSteam, usesDiscord: member.usesDiscord };
  const sendPlay = (body: Play) => setMemberPlay({ path, body, throwOnError: true });
  // The list and the member's own page show the same choices.
  const show = (
    change: Partial<MemberChoices>,
    set: Parameters<NonNullable<Parameters<typeof useChange<Play>>[0]['show']>>[1],
  ) => {
    set(queries.memberChoices, (list: MemberChoicesList) => ({
      ...list,
      members: list.members.map((item) => (item.userId === member.userId ? { ...item, ...change } : item)),
    }));
    set(queries.memberRecord(member.userId), (record) => ({ ...record, choices: { ...record.choices, ...change } }));
  };
  const play = useChange<Play>({
    send: sendPlay,
    done: () => t('Mem_Saved', name),
    undo: () => () => sendPlay(before),
    show,
    refresh,
  });
  const stats = useChange<boolean>({
    send: (shares) => setMemberStats({ path, body: { shares }, throwOnError: true }),
    done: () => t('Mem_Saved', name),
    show: (sharesStats, set) => show({ sharesStats }, set),
    refresh,
  });
  return { setPlay: (change: Partial<Play>) => play.mutate({ ...before, ...change }), setStats: stats.mutate };
}

export function ChoiceToggles({
  member,
  choices,
  canChange,
  stopSharing,
}: {
  member: MemberChoices;
  choices: Choices;
  canChange: boolean;
  /** Asks first, because the saved numbers are deleted. */
  stopSharing: () => void;
}) {
  const t = useText();
  return (
    <>
      {member.problem && (
        <p role="status" className="mb-3 rounded-card bg-warn-tint p-3 text-small text-warn">
          {t(problems[member.problem])}
        </p>
      )}
      <Toggle
        label={t('Mem_Play')}
        hint={t('Mem_PlayHint')}
        checked={member.showsPlay}
        disabled={!canChange}
        onChange={(showsPlay) => choices.setPlay({ showsPlay })}
      />
      <Toggle
        label={t('Mem_FromSteam')}
        checked={member.usesSteam}
        disabled={!canChange || !member.showsPlay}
        onChange={(usesSteam) => choices.setPlay({ usesSteam })}
      />
      <Toggle
        label={t('Mem_FromDiscord')}
        checked={member.usesDiscord}
        disabled={!canChange || !member.showsPlay}
        onChange={(usesDiscord) => choices.setPlay({ usesDiscord })}
      />
      <Toggle
        label={t('Mem_Stats')}
        checked={member.sharesStats}
        disabled={!canChange}
        onChange={(shares) => (shares ? choices.setStats(true) : stopSharing())}
      />
    </>
  );
}

export function StopSharing({
  member,
  choices,
  open,
  close,
}: {
  member: MemberChoices;
  choices: Choices;
  open: boolean;
  close: () => void;
}) {
  const t = useText();
  const { person } = useServer();
  return (
    <Confirm
      open={open}
      close={close}
      title={t('Mem_StatsAsk', person(member.userId).name)}
      action={t('Mem_StatsAction')}
      onConfirm={() => {
        close();
        choices.setStats(false);
      }}
    >
      <p>{t('Mem_StatsBody')}</p>
    </Confirm>
  );
}
