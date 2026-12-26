import { type ComponentRef, use, useRef, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Ghost, PhasmophobiaGuide } from '@/api/generated';
import { type Fit, type Mark, type Notes, noNotes, sort } from '@/features/fit';
import { difficultyNames, evidenceLook } from '@/features/names';
import type { TextKey } from '@/lib/textKey';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Badge, Button, Empty, Icon, IconButton, ScrollTo, Section, Segments, Toggle, Txt } from '../ui';
import { useEvidenceColor } from './Evidence';
import { GhostCard, GhostSheet } from './Ghosts';
import { Fold } from './parts';
import { Sign } from './Signs';

/** Mark what you found and what isn't there; the ghosts that still fit stay. */
export function Finder({
  guide,
  notes,
  setNotes,
}: {
  guide: PhasmophobiaGuide;
  notes: Notes;
  setNotes: (notes: Notes) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const colors = useColors();
  const scrollTo = use(ScrollTo);
  const results = useRef<ComponentRef<typeof View>>(null);
  const [open, setOpen] = useState<Ghost>();
  const change = (next: Partial<Notes>) => setNotes({ ...notes, ...next });
  const { marks, difficulty, custom, seen, crossed } = notes;
  const { contract, possible, out, useless, touched } = sort(guide, notes);
  const why = ({ reason, entry }: Fit) => {
    if (!reason) return t('Ph_Out_crossed');
    if (reason.why === 'count') return t('Ph_Out_count', contract.count);
    const what =
      reason.why === 'seen'
        ? t(`Ph_Seen_${reason.sighting}` as TextKey)
        : reason.evidence
          ? t(evidenceLook(reason.evidence).label)
          : '';
    return t(`Ph_Out_${reason.why}` as TextKey, entry.ghost.name, what);
  };
  const choices = [...guide.difficulties.filter(({ id }) => id !== 'custom'), { id: 'custom', evidence: custom.count }];
  const count = t('Ph_Possible', possible.length, guide.ghosts.length);
  return (
    <>
      <Txt size="heading">{`1. ${t('Ph_Difficulty')}`}</Txt>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Ph_Difficulty')}
          value={difficulty}
          onChange={(value) => change({ difficulty: value })}
          options={choices.map(({ id, evidence }) => ({
            value: id,
            label: `${t(difficultyNames[id] ?? 'Ph_Diff_custom')} (${t('Ph_EvidenceCount', format.number(evidence))})`,
          }))}
        />
      </View>
      {difficulty === 'custom' && (
        <Section title={t('Ph_CustomCount')}>
          <Segments
            value={String(custom.count)}
            options={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
            onChange={(value) => change({ custom: { ...custom, count: Number(value) } })}
          />
          <Toggle
            label={t('Ph_ForcedRule')}
            hint={t('Ph_ForcedHelp')}
            value={custom.forced}
            onChange={(forced) => change({ custom: { ...custom, forced } })}
          />
        </Section>
      )}
      <Section
        title={`2. ${t('Ph_Evidence')}`}
        aside={
          <Button disabled={!touched} onPress={() => setNotes({ ...noNotes, difficulty, custom })}>
            {t('Ph_Reset')}
          </Button>
        }
      >
        {!touched && <Txt bold>{t('Ph_StartHere')}</Txt>}
        <Txt size="small" tone="muted">
          {t('Ph_EvidenceHelp')}
        </Txt>
        {guide.evidence.map((id) => (
          <EvidenceRow
            key={id}
            id={id}
            mark={marks[id]}
            useless={useless.includes(id)}
            set={(mark) => change({ marks: { ...marks, [id]: mark } })}
          />
        ))}
        <Button icon="chevron" kind="primary" onPress={() => results.current && scrollTo(results.current)}>
          {count}
        </Button>
      </Section>
      <Fold title={t('Ph_Seen')} aside={seen.length > 0 && <Badge tone="info">{t('Ph_SeenCount', seen.length)}</Badge>}>
        <Txt size="small" tone="muted">
          {t('Ph_SeenHelp')}
        </Txt>
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
          {guide.sightings.map(({ id }) => {
            const on = seen.includes(id);
            return (
              <Pressable
                key={id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => change({ seen: on ? seen.filter((item) => item !== id) : [...seen, id] })}
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  paddingHorizontal: 12,
                  paddingVertical: 6,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: on ? colors.mint : colors.borderStrong,
                  backgroundColor: on ? colors.surface2 : 'transparent',
                }}
              >
                <Txt size="small" bold={on}>
                  {t(`Ph_Seen_${id}` as TextKey)}
                </Txt>
              </Pressable>
            );
          })}
        </View>
      </Fold>
      <View ref={results} collapsable={false}>
        <Txt size="heading">{`3. ${count}`}</Txt>
      </View>
      {possible.length === 0 && <Empty title={t('Ph_None')} body={t('Ph_NoneBody')} />}
      {possible.map(({ entry: { ghost }, left }) => (
        <GhostCard
          key={ghost.id}
          ghost={ghost}
          evidence={left}
          heading={left.length > 0 ? t('Ph_StillToFind') : t(contract.count === 0 ? 'Ph_NothingToFind' : 'Ph_AllFound')}
          clues={1}
          show={() => setOpen(ghost)}
          aside={
            <IconButton
              icon="close"
              label={t('Ph_CrossOut', ghost.name)}
              onPress={() => change({ crossed: [...crossed, ghost.id] })}
            />
          }
        />
      ))}
      {out.length > 0 && (
        <Section title={t('Ph_RuledOut', out.length)}>
          {out.map((item) => {
            const { ghost } = item.entry;
            return (
              <View key={ghost.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 40 }}>
                <View style={{ flex: 1 }}>
                  <Txt tone="muted" style={{ textDecorationLine: 'line-through' }}>
                    {ghost.name}
                  </Txt>
                  <Txt size="small" tone="subtle">
                    {why(item)}
                  </Txt>
                </View>
                {!item.reason && (
                  <Button onPress={() => change({ crossed: crossed.filter((id) => id !== ghost.id) })}>
                    {t('Ph_BringBack')}
                  </Button>
                )}
              </View>
            );
          })}
        </Section>
      )}
      <GhostSheet ghost={open} close={() => setOpen(undefined)} />
    </>
  );
}

function EvidenceRow({
  id,
  mark,
  useless,
  set,
}: {
  id: string;
  mark: Mark | undefined;
  useless: boolean;
  set: (mark: Mark | undefined) => void;
}) {
  const t = useText();
  const colors = useColors();
  const color = useEvidenceColor();
  const { label, icon } = evidenceLook(id);
  const choices = [
    ['found', 'check', 'Ph_Found', colors.mint],
    ['none', 'close', 'Ph_NotThere', colors.danger],
  ] as const;
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: 10,
        minHeight: 56,
        paddingLeft: 12,
        paddingRight: 6,
        borderRadius: 8,
        borderWidth: 1,
        borderColor: mark === 'found' ? colors.mint : colors.borderStrong,
        opacity: mark === 'none' || useless ? 0.6 : 1,
      }}
    >
      <Sign icon={icon} color={color(id)} size={32} />
      <View style={{ flex: 1 }}>
        <Txt style={mark === 'none' && { textDecorationLine: 'line-through' }}>{t(label)}</Txt>
        {useless && (
          <Txt size="caption" tone="subtle">
            {t('Ph_Useless')}
          </Txt>
        )}
      </View>
      {choices.map(([value, choiceIcon, text, ink]) => (
        <Pressable
          key={value}
          accessibilityRole="button"
          accessibilityState={{ selected: mark === value }}
          accessibilityLabel={`${t(label)}: ${t(text)}`}
          // A mark that can't be is still allowed: the game may have changed.
          onPress={() => set(mark === value ? undefined : value)}
          style={{
            width: 44,
            height: 44,
            alignItems: 'center',
            justifyContent: 'center',
            borderRadius: 8,
            borderWidth: 1,
            borderColor: mark === value ? ink : colors.borderStrong,
            backgroundColor: mark === value ? colors.surface2 : undefined,
          }}
        >
          <Icon name={choiceIcon} color={mark === value ? ink : colors.muted} />
        </Pressable>
      ))}
    </View>
  );
}
