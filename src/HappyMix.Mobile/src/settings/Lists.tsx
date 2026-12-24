import { useQuery } from '@tanstack/react-query';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import type { EsportsTeam, ServerSetting } from '@/api/generated';
import { items, twitchHandle } from '@/settings/values';
import { Choice } from '../pickers';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Button, IconButton, Input, Picture, Segments, Txt } from '../ui';
import { useDebounced } from '../useDebounced';

interface ListProps {
  setting: ServerSetting;
  value: string;
  onChange: (value: string) => void;
}

/** A list that follows the bot's usual one, is the server's own, or is empty on purpose. */
function OwnList({
  setting,
  value,
  onChange,
  none,
  nameOf,
  picture,
  add,
}: ListProps & {
  none: string;
  nameOf: (item: string) => string;
  picture?: (item: string) => ReactNode;
  add: (list: string[], append: (item: string) => void) => ReactNode;
}) {
  const t = useText();
  const colors = useColors();
  // "Our own" stays chosen while its list is still empty.
  const [own, setOwn] = useState(false);
  const mode = value === 'default' ? 'default' : value || own ? 'own' : 'none';
  const list = items(value === 'default' ? setting.inherited : value);
  const full = list.length >= (setting.max ?? Number.MAX_SAFE_INTEGER);
  return (
    <>
      <Segments
        value={mode}
        options={[
          { value: 'default', label: t('Cfg_ListUsual') },
          { value: 'own', label: t('Cfg_ListOwn') },
          { value: 'none', label: t('Cfg_ListNone') },
        ]}
        onChange={(next) => {
          setOwn(next === 'own');
          onChange(next === 'default' ? 'default' : next === 'none' ? '' : list.join(','));
        }}
      />
      {mode === 'none' ? (
        <Txt size="small" tone="muted">
          {none}
        </Txt>
      ) : list.length === 0 ? (
        <Txt size="small" tone="muted">
          {t('Cfg_ListEmpty')}
        </Txt>
      ) : (
        <View
          style={{ borderWidth: 1, borderColor: colors.border, borderRadius: 8, opacity: mode === 'own' ? 1 : 0.75 }}
        >
          {list.map((item) => (
            <View
              key={item}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 46, paddingLeft: 12 }}
            >
              {picture?.(item)}
              <Txt size="small" style={{ flex: 1 }}>
                {nameOf(item)}
              </Txt>
              {mode === 'own' && (
                <IconButton
                  icon="close"
                  label={t('Cfg_RemoveRole', nameOf(item))}
                  onPress={() => {
                    setOwn(true);
                    onChange(list.filter((other) => other !== item).join(','));
                  }}
                />
              )}
            </View>
          ))}
        </View>
      )}
      {mode === 'own' &&
        (full ? (
          <Txt size="small" tone="subtle">
            {t('Cfg_ListFull', list.length)}
          </Txt>
        ) : (
          add(list, (item) => onChange([...list, item].join(',')))
        ))}
    </>
  );
}

const Logo = ({ team }: { team: EsportsTeam }) => (
  <Picture id={String(team.id)} name={team.acronym || team.name} url={team.imageUrl} size={24} square />
);

export function TeamList({ known, ...props }: ListProps & { known: EsportsTeam[] }) {
  const t = useText();
  const { queries } = useServer();
  const [text, setText] = useState('');
  // Teams found here have names before the page knows them.
  const [found, setFound] = useState<EsportsTeam[]>([]);
  const search = useDebounced(text.trim(), 300);
  const teams = useQuery(queries.teams(props.setting.section, search));
  const teamOf = (id: string) => [...known, ...found].find((team) => String(team.id) === id);
  return (
    <OwnList
      {...props}
      none={t('Cfg_NoTeams')}
      nameOf={(id) => teamOf(id)?.name ?? t('Cfg_TeamUnknown', id)}
      picture={(id) => {
        const team = teamOf(id);
        return team && <Logo team={team} />;
      }}
      add={(list, append) => (
        <>
          <Input label={t('Cfg_FindTeam')} value={text} onChangeText={setText} />
          {search.length > 1 && teams.isError && (
            <Txt size="small" tone="danger">
              {teams.error.message}
            </Txt>
          )}
          {search.length > 1 && teams.data?.length === 0 && (
            <Txt size="small" tone="muted">
              {t('Cfg_NoTeamFound')}
            </Txt>
          )}
          {search.length > 1 &&
            teams.data?.map((team) => (
              <Choice
                key={team.id}
                label={team.name}
                hint={[team.acronym, team.location].filter(Boolean).join(' · ')}
                selected={list.includes(String(team.id))}
                disabled={list.includes(String(team.id))}
                before={<Logo team={team} />}
                onPress={() => {
                  setFound([...found, team]);
                  append(String(team.id));
                  setText('');
                }}
              />
            ))}
        </>
      )}
    />
  );
}

export function TwitchList(props: ListProps) {
  const t = useText();
  const [text, setText] = useState('');
  const handle = twitchHandle(text);
  return (
    <OwnList
      {...props}
      none={t('Cfg_NoTwitch')}
      nameOf={(name) => name}
      add={(list, append) => (
        <>
          <Input
            label={t('Cfg_TwitchAdd')}
            value={text}
            autoCapitalize="none"
            autoCorrect={false}
            onChangeText={setText}
          />
          {text.trim() !== '' && !handle && (
            <Txt size="small" tone="danger">
              {t('Cfg_TwitchWrong')}
            </Txt>
          )}
          <Button
            disabled={!handle || list.includes(handle)}
            onPress={() => {
              if (handle) append(handle);
              setText('');
            }}
          >
            {t('Cfg_Add')}
          </Button>
        </>
      )}
    />
  );
}

/** What counts when streams are chosen: the first one the most, a switched-off one not at all. */
export function OrderList({ setting, value, onChange }: ListProps) {
  const t = useText();
  const used = items(value);
  const all = [...used, ...(setting.choices ?? []).filter((item) => !used.includes(item))];
  const move = (item: string, by: number) => {
    const next = used.filter((other) => other !== item);
    next.splice(used.indexOf(item) + by, 0, item);
    onChange(next.join(','));
  };
  return all.map((item) => {
    const place = used.indexOf(item);
    const name = t(`Cfg_Order_${item}` as 'Cfg_Order_language');
    return (
      <View key={item} style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        <View style={{ flex: 1 }}>
          <Choice
            label={place < 0 ? name : `${place + 1}. ${name}`}
            selected={place >= 0}
            onPress={() => onChange((place < 0 ? [...used, item] : used.filter((other) => other !== item)).join(','))}
          />
        </View>
        {place > 0 && <IconButton icon="up" label={t('Cfg_MoveUp', name)} onPress={() => move(item, -1)} />}
        {place >= 0 && place < used.length - 1 && (
          <IconButton icon="chevron" label={t('Cfg_MoveDown', name)} onPress={() => move(item, 1)} />
        )}
      </View>
    );
  });
}
