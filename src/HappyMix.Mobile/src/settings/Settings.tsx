import { type Href, router } from 'expo-router';
import { useEffect, useState } from 'react';
import { BackHandler, Pressable, View } from 'react-native';
import { createGameChannel, postEsportsWeek, type ServerSetting } from '@/api/generated';
import { beforeSave, current, edited, isValid, matches, type Values } from '@/settings/values';
import { gameSections, type Page, sectionIcons, textKey } from '@/settings/words';
import { useChange } from '../changes';
import { useServer, useText } from '../server';
import type { TextKey } from '../text';
import { BackButton, Button, Confirm, Empty, Icon, Input, Rows, Screen, Section, Txt } from '../ui';
import { Backgrounds } from './Backgrounds';
import { Bans } from './Bans';
import { Row } from './Controls';
import { LooksForAdmins } from './LooksForAdmins';
import { Shop } from './Shop';

/** Parts of a section with a page of their own. */
const more: Record<string, [title: TextKey, hint: TextKey, screen: string]> = {
  members: ['Mem_Title', 'Mem_Link', '/members-admin'],
  soundpad: ['Snd_Title', 'Snd_Link', '/sounds'],
};

/** Settings by section, with a search and one Save for all changes. Edits stay while one goes between sections. */
export function Settings({
  title,
  lead,
  back,
  page,
  section,
  send,
  parts,
  link,
  onRefresh,
}: {
  title: string;
  lead?: string;
  back: Href;
  page: Page;
  /** Opens at once. */
  section?: string;
  send: (changes: Values) => Promise<unknown>;
  parts: string[][];
  link?: { label: string; to: string };
  onRefresh: () => Promise<unknown>;
}) {
  const t = useText();
  const [edits, setEdits] = useState<Values>({});
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState(section);
  // The phone's own Back goes to the list of sections first.
  const inside = open !== undefined && open !== section;
  useEffect(() => {
    if (!inside) return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      setOpen(undefined);
      return true;
    });
    return () => listener.remove();
  }, [inside]);
  const { settings } = page;
  const values = current(settings, edits);
  const changed = settings.filter((setting) => setting.key in edits);
  const save = useChange<Values>({
    send,
    done: () => t('Plan_Saved'),
    // Read before the page is refreshed, so these are the values from before the save.
    undo: (changes) => {
      const before = beforeSave(settings, changes);
      return () => send(before);
    },
    after: () => setEdits({}),
    parts,
  });
  const words = (setting: ServerSetting) =>
    [t(textKey(setting.section)), t(textKey(setting.key)), t(textKey(setting.key, '_Hint'))].join(' ');
  const typed = search.trim();
  // A game has many settings: those that do nothing right now only show up in a search.
  const shown = settings.filter((setting) =>
    typed
      ? matches(words(setting), typed)
      : setting.section === open &&
        !(
          gameSections.includes(setting.section) &&
          setting.parent?.startsWith(setting.section) &&
          values[setting.parent] !== 'true'
        ),
  );
  const sections = [...new Set((typed ? shown : settings).map((setting) => setting.section))];
  const row = (setting: ServerSetting) => (
    <View key={setting.key} style={{ gap: 14 }}>
      {setting.key === 'coins.looks' && <Txt bold>{t('Cfg_Looks')}</Txt>}
      <Row
        page={page}
        setting={setting}
        values={values}
        onChange={(value) => setEdits((before) => edited(settings, before, setting.key, value))}
        extra={
          gameSections.includes(setting.section) && setting.kind === 'channel' && !values[setting.key] ? (
            <NewChannel game={setting.section} />
          ) : null
        }
      />
    </View>
  );
  return (
    <Screen
      onRefresh={onRefresh}
      footer={
        changed.length > 0 && (
          <>
            <Txt size="small" bold>
              {t('Set_Unsaved')}
            </Txt>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              <Button style={{ flex: 1 }} disabled={save.isPending} onPress={() => setEdits({})}>
                {t('Set_Discard')}
              </Button>
              <Button
                style={{ flex: 1 }}
                kind="primary"
                busy={save.isPending}
                disabled={changed.some((setting) => !isValid(setting, values[setting.key] ?? ''))}
                onPress={() => save.mutate(edits)}
              >
                {t('Plan_Save')}
              </Button>
            </View>
          </>
        )
      }
    >
      {open && !typed ? (
        <Button
          kind="quiet"
          icon="previous"
          style={{ alignSelf: 'flex-start', paddingHorizontal: 0 }}
          onPress={() => setOpen(undefined)}
        >
          {title}
        </Button>
      ) : (
        <>
          <BackButton to={back} />
          <Txt size="title">{title}</Txt>
          {lead && <Txt tone="muted">{lead}</Txt>}
          <Input label={t('Cfg_Search')} value={search} onChangeText={setSearch} />
        </>
      )}
      {!open && !typed && link && (
        <Button icon="code" onPress={() => router.push(link.to as Href)}>
          {link.label}
        </Button>
      )}
      {typed && sections.length === 0 && <Empty title={t('Cfg_None', typed)} body={t('Cfg_NoneBody')} />}
      {typed ? (
        sections.map((key) => (
          <Section key={key} title={t(textKey(key))}>
            {shown.filter((setting) => setting.section === key).map(row)}
          </Section>
        ))
      ) : open ? (
        <>
          <Section title={t(textKey(open))}>{shown.map(row)}</Section>
          {open === 'esports' && <PostWeek unsaved={changed.length > 0} />}
          {open === 'coins' && (
            <>
              <LooksForAdmins values={values} />
              <Backgrounds />
              <Shop page={page} />
            </>
          )}
          {open === 'soundpad' && <Bans page={page} />}
          {more[open] && <More to={more[open]} />}
        </>
      ) : (
        <Rows>
          {sections.map((key) => (
            <Pressable
              key={key}
              accessibilityRole="button"
              onPress={() => setOpen(key)}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 54, paddingHorizontal: 16 }}
            >
              <Icon name={gameSections.includes(key) ? 'games' : (sectionIcons[key] ?? 'settings')} />
              <Txt style={{ flex: 1 }}>{t(textKey(key))}</Txt>
              {changed.some((setting) => setting.section === key) && <Txt tone="mint">•</Txt>}
              <Icon name="next" size={16} />
            </Pressable>
          ))}
        </Rows>
      )}
    </Screen>
  );
}

function More({ to: [title, hint, screen] }: { to: [TextKey, TextKey, string] }) {
  const t = useText();
  return (
    <Section title={t(title)}>
      <Txt size="small" tone="subtle">
        {t(hint)}
      </Txt>
      <Button icon="next" onPress={() => router.push(screen as Href)}>
        {t(title)}
      </Button>
    </Section>
  );
}

/** Makes the game's own channel in Discord and uses it at once. */
function NewChannel({ game }: { game: string }) {
  const t = useText();
  const { server } = useServer();
  const create = useChange({
    send: () => createGameChannel({ path: { guildId: server.id, game }, throwOnError: true }),
    done: () => t('Cfg_ChannelMade', `${game}-announcements`),
    parts: [['settings']],
  });
  return (
    <Button icon="plus" busy={create.isPending} onPress={() => create.mutate()}>
      {t('Cfg_ChannelMake', `${game}-announcements`)}
    </Button>
  );
}

function PostWeek({ unsaved }: { unsaved: boolean }) {
  const t = useText();
  const { server } = useServer();
  const [asking, setAsking] = useState(false);
  const [posted, setPosted] = useState<number>();
  const post = useChange({
    send: async () => setPosted((await postEsportsWeek({ path: { guildId: server.id }, throwOnError: true })).data),
    parts: [],
  });
  return (
    <Section title={t('Cfg_WeekNow')}>
      <Txt size="small" tone="subtle">
        {unsaved
          ? t('Cfg_WeekSaveFirst')
          : posted === undefined
            ? t('Cfg_WeekNowHint')
            : t(posted ? 'Cfg_WeekPosted' : 'Cfg_WeekNothing', posted)}
      </Txt>
      <Button busy={post.isPending} disabled={unsaved} onPress={() => setAsking(true)}>
        {t('Cfg_WeekPost')}
      </Button>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Cfg_WeekAsk')}
        body={t('Cfg_WeekNowHint')}
        action={t('Cfg_WeekPost')}
        onConfirm={() => {
          setAsking(false);
          post.mutate();
        }}
      />
    </Section>
  );
}
