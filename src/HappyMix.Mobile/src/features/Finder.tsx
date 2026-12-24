import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { Ghost, PhasmophobiaGuide } from '@/api/generated';
import { type Fit, impossible, judge, type Mark, type Marks } from '@/features/fit';
import { difficultyNames, evidenceLook } from '@/features/names';
import type { TextKey } from '@/lib/textKey';
import { Select } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, Card, Empty, Icon, IconButton, Section, Segments, Toggle, Txt } from '../ui';
import { Evidence, useEvidenceColor } from './Evidence';
import { GhostSheet } from './Ghosts';

const custom = 'custom';

/** Mark what you found and what isn't there; the ghosts that still fit stay. */
export function Finder({ guide }: { guide: PhasmophobiaGuide }) {
  const t = useText();
  const { format } = useServer();
  const [marks, setMarks] = useState<Marks>({});
  const [difficulty, setDifficulty] = useState('professional');
  const [count, setCount] = useState(3);
  const [forced, setForced] = useState(true);
  const [crossed, setCrossed] = useState<string[]>([]);
  const [open, setOpen] = useState<Ghost>();
  const preset = guide.difficulties.find(({ id }) => id === difficulty);
  const contract = preset && difficulty !== custom ? { count: preset.evidence, forced: true } : { count, forced };
  const fits = guide.ghosts.map((entry) => judge(entry, marks, contract));
  const possible = fits
    .filter((item) => item.possible && !crossed.includes(item.entry.ghost.id))
    .toSorted((one, other) => one.left.length - other.left.length);
  const out = fits.filter((item) => !item.possible || crossed.includes(item.entry.ghost.id));
  const useless = impossible(guide.ghosts, guide.evidence, marks, contract);
  const touched = Object.values(marks).some(Boolean) || crossed.length > 0;
  const why = ({ reason, entry }: Fit) => {
    if (!reason) return t('Ph_Out_crossed');
    const evidence = reason.evidence ? t(evidenceLook(reason.evidence).label) : '';
    if (reason.why === 'count') return t('Ph_Out_count', contract.count);
    return t(`Ph_Out_${reason.why}` as TextKey, entry.ghost.name, evidence);
  };
  return (
    <>
      <Section title={t('Ph_Difficulty')}>
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Ph_Difficulty')}
            value={difficulty}
            onChange={setDifficulty}
            options={[...guide.difficulties.filter(({ id }) => id !== custom), { id: custom, evidence: count }].map(
              (item) => ({
                value: item.id,
                label: t(difficultyNames[item.id] ?? 'Ph_Diff_custom'),
                hint: t('Ph_EvidenceCount', format.number(item.evidence)),
              }),
            )}
          />
        </View>
        {difficulty === custom ? (
          <>
            <Txt size="small" bold>
              {t('Ph_CustomCount')}
            </Txt>
            <Segments
              value={String(count)}
              options={['0', '1', '2', '3'].map((value) => ({ value, label: value }))}
              onChange={(value) => setCount(Number(value))}
            />
            <Toggle label={t('Ph_ForcedRule')} hint={t('Ph_ForcedHelp')} value={forced} onChange={setForced} />
          </>
        ) : (
          <Txt size="small" tone="subtle">
            {t('Ph_EvidenceCount', format.number(contract.count))}
          </Txt>
        )}
      </Section>
      <Section
        title={t('Ph_Evidence')}
        aside={
          <Button
            disabled={!touched}
            onPress={() => {
              setMarks({});
              setCrossed([]);
            }}
          >
            {t('Ph_Reset')}
          </Button>
        }
      >
        <Txt size="small" tone="muted">
          {t('Ph_EvidenceHelp')}
        </Txt>
        {guide.evidence.map((id) => (
          <EvidenceRow
            key={id}
            id={id}
            mark={marks[id]}
            useless={useless.includes(id)}
            set={(mark) => setMarks({ ...marks, [id]: mark })}
          />
        ))}
      </Section>
      <Txt size="heading">{t('Ph_Possible', possible.length, guide.ghosts.length)}</Txt>
      {possible.length === 0 && <Empty title={t('Ph_None')} body={t('Ph_NoneBody')} />}
      {possible.map(({ entry: { ghost }, left }) => (
        <Card key={ghost.id} style={{ gap: 10 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Txt bold style={{ flex: 1 }}>
              {ghost.name}
            </Txt>
            <IconButton
              icon="close"
              label={t('Ph_CrossOut', ghost.name)}
              onPress={() => setCrossed([...crossed, ghost.id])}
            />
          </View>
          {left.length > 0 ? (
            <View style={{ gap: 6 }}>
              <Txt size="caption" tone="subtle">
                {t('Ph_StillToFind')}
              </Txt>
              {left.map((id) => (
                <Evidence key={id} id={id} />
              ))}
            </View>
          ) : (
            <Txt size="small" tone="muted">
              {t(contract.count === 0 ? 'Ph_NothingToFind' : 'Ph_AllFound')}
            </Txt>
          )}
          {ghost.clues[0] && (
            <Txt size="small" tone="muted">
              {ghost.clues[0]}
            </Txt>
          )}
          <Button onPress={() => setOpen(ghost)}>{t('Ph_Details')}</Button>
        </Card>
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
                  <Button onPress={() => setCrossed(crossed.filter((id) => id !== ghost.id))}>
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
      <Icon name={icon} color={color(id)} />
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
