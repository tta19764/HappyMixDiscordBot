import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { IconName } from '@/components/icons';
import {
  type Arena,
  arenaWords,
  findArenas,
  goldBy,
  say,
  stageKinds,
  stageMark,
  stages,
  withDone,
} from '@/features/dota-event/event';
import { Choice } from '../../pickers';
import { useServer, useText } from '../../server';
import { useColors } from '../../theme';
import { Badge, Button, Card, Empty, Icon, Input, Txt } from '../../ui';
import type { Props } from './parts';

const icons: Record<string, IconName> = { boss: 'shield', show: 'star', final: 'trophy' };
const acts = [0, 1, 2];

/** The stages of a run: which one is on, what comes there and what is behind. */
export function Stages({ run, onChange }: Props) {
  const t = useText();
  const [search, setSearch] = useState('');
  const found = findArenas(search);
  return (
    <>
      <Input label={t('De_FindArena')} value={search} onChangeText={setSearch} />
      {!search.trim() ? (
        <>
          <Road run={run} onChange={onChange} />
          <Details run={run} onChange={onChange} />
        </>
      ) : found.length > 0 ? (
        <View style={{ gap: 8 }}>
          {found.map(({ stage, arena }) => (
            <Choice
              key={arena.key}
              label={say(arena.name, t.language)}
              hint={say(stages[stage]?.name ?? '', t.language)}
              selected={false}
              onPress={() => {
                onChange({ ...run, stage, arenas: { ...run.arenas, [stage]: arena.key } });
                setSearch('');
              }}
            />
          ))}
        </View>
      ) : (
        <Empty title={t('De_NoArena')} body={t('De_NoArenaBody')} />
      )}
    </>
  );
}

function Road({ run, onChange }: Props) {
  const t = useText();
  const colors = useColors();
  return (
    <Card style={{ gap: 14 }}>
      {acts.map((act) => (
        <View key={act} style={{ gap: 6 }}>
          <Txt size="small" tone="muted">
            {t('De_Act', act + 1)}
          </Txt>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {stages.slice(act * 5, act * 5 + 5).map((stage, place) => {
              const index = act * 5 + place;
              const done = run.done.includes(index);
              const open = run.stage === index;
              const mark = stageMark(stage);
              const name = say(stage.name, t.language);
              const ink = done ? colors.mint : colors.text;
              return (
                <Pressable
                  key={index}
                  accessibilityRole="button"
                  accessibilityLabel={done ? `${name}, ${t('De_MarkDone')}` : name}
                  accessibilityState={{ selected: open }}
                  onPress={() => onChange({ ...run, stage: index })}
                  style={({ pressed }) => ({
                    flex: 1,
                    height: 48,
                    borderRadius: 8,
                    borderWidth: open ? 2 : 1,
                    borderColor: open ? colors.brand : done ? 'transparent' : colors.borderStrong,
                    backgroundColor: done ? colors.mintTint : 'transparent',
                    alignItems: 'center',
                    justifyContent: 'center',
                    opacity: pressed ? 0.7 : 1,
                  })}
                >
                  {mark ? (
                    <Txt bold style={{ color: ink }}>
                      {mark}
                    </Txt>
                  ) : (
                    <Icon name={icons[stage.kind] ?? 'star'} color={ink} />
                  )}
                  {done && (
                    <View
                      style={{
                        position: 'absolute',
                        top: -7,
                        right: -7,
                        width: 20,
                        height: 20,
                        borderRadius: 10,
                        alignItems: 'center',
                        justifyContent: 'center',
                        backgroundColor: colors.brand,
                      }}
                    >
                      <Icon name="check" size={13} color={colors.brandInk} />
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Card>
  );
}

function Details({ run, onChange }: Props) {
  const t = useText();
  const { format } = useServer();
  const stage = stages[run.stage];
  if (!stage) return null;
  const arena = stage.arenas.find(({ key }) => key === run.arenas[run.stage]) ?? stage.arenas[0];
  const done = run.done.includes(run.stage);
  const known = arena && arenaWords[arena.key];
  const facts: string[] = [
    ...(stage.gold > 0 ? [t('De_Gold', format.number(stage.gold))] : []),
    ...(stage.kind === 'show' ? [t('De_ShowGold')] : []),
    ...(arena?.seconds ? [t('De_Seconds', arena.seconds)] : []),
    ...(stage.reroll > 0 ? [t('De_Reroll', format.number(stage.reroll))] : []),
  ];
  return (
    <Card style={{ gap: 16 }}>
      <View style={{ gap: 6 }}>
        <Txt size="heading">{say(stage.name, t.language)}</Txt>
        <Badge tone={stage.kind === 'fight' ? 'plain' : stage.kind === 'show' ? 'info' : 'warn'}>
          {t(stageKinds[stage.kind])}
        </Badge>
        {facts.length > 0 && (
          <Txt size="small" tone="muted">
            {facts.join(' · ')}
          </Txt>
        )}
      </View>
      {stage.arenas.length > 1 && (
        <View style={{ gap: 8 }}>
          <Txt size="small" bold>
            {t('De_WhichArena')}
          </Txt>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {stage.arenas.map(({ key, name }) => (
              <Button
                key={key}
                selected={key === arena?.key}
                onPress={() => onChange({ ...run, arenas: { ...run.arenas, [run.stage]: key } })}
              >
                {say(name, t.language)}
              </Button>
            ))}
          </View>
        </View>
      )}
      {arena && <Foes arena={arena} />}
      {known && (
        <>
          <Told title={t('De_Comes')}>{known.comes[t.language]}</Told>
          <Told title={t('De_Todo')} good>
            {known.todo[t.language]}
          </Told>
        </>
      )}
      <Button
        kind={done ? 'plain' : 'primary'}
        icon={done ? 'close' : 'check'}
        onPress={() => onChange(withDone(run, run.stage))}
      >
        {t(done ? 'De_Undo' : 'De_MarkDone')}
      </Button>
      <Txt size="small" tone="muted">
        {t('De_GoldSoFar', format.number(goldBy(run.stage)))}
      </Txt>
    </Card>
  );
}

function Told({ title, good, children }: { title: string; good?: boolean; children: string }) {
  const colors = useColors();
  return (
    <View style={{ padding: 12, gap: 3, borderRadius: 8, backgroundColor: good ? colors.mintTint : colors.surface2 }}>
      <Txt size="small" bold tone={good ? 'mint' : 'text'}>
        {title}
      </Txt>
      <Txt>{children}</Txt>
    </View>
  );
}

/** Who comes, with the numbers of the easiest level. */
function Foes({ arena: { boss, enemies } }: { arena: Arena }) {
  const t = useText();
  const { format } = useServer();
  if (!boss && !enemies?.length) return null;
  return (
    <View style={{ gap: 6 }}>
      {boss && (
        <View>
          <Txt bold>{say(boss.name, t.language)}</Txt>
          <Txt size="small" tone="muted">
            {[t('De_Health', format.number(boss.health)), t('De_Armor', boss.armor), t('De_Magic', boss.magic)].join(
              ' · ',
            )}
          </Txt>
        </View>
      )}
      {enemies?.map(({ name, health }) => (
        <View key={say(name, 'en')} style={{ flexDirection: 'row', gap: 12 }}>
          <Txt bold style={{ flex: 1 }}>
            {say(name, t.language)}
          </Txt>
          <Txt size="small" tone="muted">
            {t('De_Health', format.number(health))}
          </Txt>
        </View>
      ))}
      <Txt size="caption" tone="subtle">
        {t('De_FirstLevel')}
      </Txt>
    </View>
  );
}
