import { useQuery } from '@tanstack/react-query';
import { type Href, router } from 'expo-router';
import { type ReactNode, useState } from 'react';
import { View } from 'react-native';
import type { IconName } from '@/components/icons';
import { groupImage } from '@/groups/rules';
import { schemes, schemeText } from '@/lib/schemes';
import { areasFor, homeHref } from '@/shell/nav';
import { score } from '@/shell/score';
import { MenuRow } from '../../src/MenuRow';
import { useOpen } from '../../src/open';
import { palettes } from '../../src/palettes';
import { usePins } from '../../src/pins';
import { useServer, useText } from '../../src/server';
import { setTheme } from '../../src/session';
import { useTheme } from '../../src/theme';
import { BackButton, IconButton, Input, Picture, Rows, Screen, Txt } from '../../src/ui';

interface Entry {
  key: string;
  title: string;
  words?: string;
  note?: string;
  icon?: IconName;
  before?: ReactNode;
  open: () => void;
  /** The address to pin. */
  pin?: string;
}

/** Every page, the member's groups, other members and a few actions. Pages and groups are pinned from here. */
export default function Search() {
  const t = useText();
  const { server, session, queries } = useServer();
  const { data: groups = [] } = useQuery(queries.groups);
  const { data: people } = useQuery(queries.people);
  const { isPinned, toggle } = usePins();
  const { dark } = useTheme();
  const open = useOpen();
  const [text, setText] = useState('');
  const typed = text.trim();
  const find = (entries: Entry[]) =>
    entries
      .map((entry) => ({ entry, points: score(entry.words ?? entry.title, typed) }))
      .filter(({ points }) => points > 0)
      .sort((a, b) => b.points - a.points)
      .map(({ entry }) => entry);
  const go = (href: Href) => () => router.push(href);
  const home = homeHref(server.id);
  const pages = areasFor(server.id, server.administrator, session.botOwner).flatMap((area) =>
    area.pages.map((page): Entry => {
      const title = t(page.label);
      const name = t(area.label);
      return {
        key: page.href,
        title,
        words: `${title} ${name}`,
        note: name === title ? undefined : name,
        icon: page.icon,
        open: page.href === home ? go('/') : () => open(page.href),
        pin: page.href === home ? undefined : page.href,
      };
    }),
  );
  const actions: Entry[] = [
    { key: 'event', title: t('Action_NewEvent'), icon: 'plus', open: go('/new-event') },
    { key: 'vote', title: t('Action_NewVote'), icon: 'plus', open: go('/new-vote') },
    {
      key: 'group',
      title: t('Action_NewGroup'),
      icon: 'plus',
      open: go({ pathname: '/groups', params: { new: '1' } }),
    },
    { key: 'help', title: t('Help'), words: `${t('Help')} ${t('Help_Commands')}`, icon: 'help', open: go('/help') },
    {
      key: 'theme',
      title: t('Action_Theme'),
      words: `${t('Action_Theme')} ${t('Theme')}`,
      icon: 'moon',
      open: () => setTheme(dark ? 'light' : 'dark'),
    },
  ];
  const parts: [string, Entry[]][] = [
    [t('Search_Pages'), find(pages)],
    [t('Search_Actions'), find(actions)],
    [
      t('Search_Groups'),
      find(
        groups.map((group) => ({
          key: group.id,
          title: group.name,
          before: <Picture id={group.id} name={group.name} url={groupImage(server.id, group)} size={26} square />,
          open: go({ pathname: '/group/[id]', params: { id: group.id } }),
          pin: `${home}/groups/${group.id}`,
        })),
      ),
    ],
    // Long lists: only once something is typed.
    ...(typed.length > 1
      ? ([
          [
            t('Theme'),
            find(
              schemes.map((scheme) => ({
                key: scheme.value,
                title: t(schemeText(scheme)),
                words: `${t(schemeText(scheme))} ${scheme.name ?? ''} ${t('Theme')}`,
                before: (
                  <View
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 11,
                      borderWidth: 4,
                      borderColor: palettes[scheme.value].mint,
                      backgroundColor: palettes[scheme.value].bg,
                    }}
                  />
                ),
                open: () => setTheme(scheme.value),
              })),
            ),
          ],
          [
            t('Search_Members'),
            find(
              [...(people?.values() ?? [])].map((one) => ({
                key: one.id,
                title: one.name,
                before: <Picture id={one.id} name={one.name} url={one.avatarUrl} size={26} />,
                open: go({ pathname: '/person/[id]', params: { id: one.id } }),
              })),
            ).slice(0, 8),
          ],
        ] satisfies [string, Entry[]][])
      : []),
  ];
  return (
    <Screen>
      <BackButton to="/" />
      <Input
        label={t('Search')}
        placeholder={t('Search_Placeholder')}
        value={text}
        onChangeText={setText}
        autoFocus
        autoCorrect={false}
        returnKeyType="go"
        onSubmitEditing={() => typed && parts.flatMap(([, entries]) => entries)[0]?.open()}
      />
      {parts.every(([, entries]) => entries.length === 0) && <Txt tone="muted">{t('Search_None')}</Txt>}
      {parts.map(
        ([title, entries]) =>
          entries.length > 0 && (
            <View key={title} style={{ gap: 8 }}>
              <Txt size="small" tone="subtle">
                {title}
              </Txt>
              <Rows>
                {entries.map(({ key, title: name, note, icon, before, open: run, pin }) => (
                  <MenuRow key={key} icon={icon} before={before} title={name} note={note} onPress={run}>
                    {pin && (
                      <IconButton
                        icon={isPinned(pin) ? 'close' : 'pin'}
                        label={`${t(isPinned(pin) ? 'Unpin' : 'Pin')}: ${name}`}
                        onPress={() => toggle({ path: pin, label: name })}
                      />
                    )}
                  </MenuRow>
                ))}
              </Rows>
            </View>
          ),
      )}
    </Screen>
  );
}
