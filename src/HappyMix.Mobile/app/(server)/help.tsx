import { useQuery } from '@tanstack/react-query';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { SlashCommand } from '@/api/generated';
import type { IconName } from '@/components/icons';
import { areasFor, homeHref } from '@/shell/nav';
import { MenuRow } from '../../src/MenuRow';
import { useOpen } from '../../src/open';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import { BackButton, Badge, Empty, Icon, Input, Loaded, Rows, Screen, Segments, Txt } from '../../src/ui';

const start: [TextKey, TextKey, IconName, string][] = [
  ['Help_Start1', 'Help_Start1Body', 'availability', 'availability'],
  ['Help_Start2', 'Help_Start2Body', 'groups', 'groups'],
  ['Help_Start3', 'Help_Start3Body', 'games', 'my-games'],
];

/** What each page is for, and the bot's Discord commands. */
export default function Help() {
  const t = useText();
  const { tab } = useLocalSearchParams<{ tab?: string }>();
  const [view, setView] = useState<'pages' | 'commands'>(tab === 'commands' ? tab : 'pages');
  return (
    <Screen>
      <BackButton to="/more" />
      <Txt size="title">{t('Help')}</Txt>
      <Txt tone="muted">{t('Help_Lead')}</Txt>
      <Segments
        value={view}
        onChange={setView}
        options={[
          { value: 'pages', label: t('Help_Pages') },
          { value: 'commands', label: t('Help_Commands') },
        ]}
      />
      {view === 'pages' ? <Pages /> : <Commands />}
    </Screen>
  );
}

function Pages() {
  const t = useText();
  const { server, session } = useServer();
  const open = useOpen();
  const home = homeHref(server.id);
  return (
    <>
      <Txt size="heading">{t('Help_Start')}</Txt>
      <Rows>
        {start.map(([title, body, icon, page], index) => (
          <MenuRow
            key={title}
            icon={icon}
            title={`${index + 1}. ${t(title)}`}
            note={t(body)}
            onPress={() => open(`${home}/${page}`)}
          />
        ))}
      </Rows>
      {areasFor(server.id, server.administrator, session.botOwner)
        .filter((area) => area.key !== 'home')
        .map((area) => (
          <View key={area.key} style={{ gap: 10 }}>
            <Txt size="heading">{t(area.label)}</Txt>
            <Rows>
              {area.pages.map((page) => (
                <MenuRow
                  key={page.href}
                  icon={page.icon}
                  title={t(page.label)}
                  note={t(page.help)}
                  onPress={() => open(page.href)}
                />
              ))}
            </Rows>
          </View>
        ))}
    </>
  );
}

function Commands() {
  const t = useText();
  const { queries } = useServer();
  const [search, setSearch] = useState('');
  const text = search.trim().toLocaleLowerCase().replace(/^\//, '');
  return (
    <>
      <Input label={t('Help_FindCommand')} value={search} onChangeText={setSearch} autoCapitalize="none" />
      <Loaded query={useQuery(queries.commands)}>
        {(groups) => {
          const found = groups
            .map((group) => ({
              ...group,
              commands: group.commands.filter((command) =>
                `${command.path} ${command.description}`.toLocaleLowerCase().includes(text),
              ),
            }))
            .filter((group) => group.commands.length > 0);
          if (found.length === 0) return <Empty title={t('Help_NoCommand')} body={t('Help_NoCommandBody')} />;
          return found.map((group) => (
            <View key={group.name} style={{ gap: 8 }}>
              <Txt size="heading">{group.name === 'general' ? t('Help_General') : `/${group.name}`}</Txt>
              <Txt size="small" tone="muted">
                {group.about}
              </Txt>
              <Rows>
                {group.commands.map((command) => (
                  <Command key={command.path} command={command} />
                ))}
              </Rows>
            </View>
          ));
        }}
      </Loaded>
    </>
  );
}

function Command({ command }: { command: SlashCommand }) {
  const t = useText();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ padding: 14, gap: 10 }}>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        onPress={() => setOpen(!open)}
        style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}
      >
        <View style={{ flex: 1 }}>
          <Txt bold>{`/${command.path}`}</Txt>
          <Txt size="small" tone="muted">
            {command.description}
          </Txt>
        </View>
        <Icon name={open ? 'up' : 'chevron'} size={16} />
      </Pressable>
      {open && command.details && <Txt size="small">{command.details}</Txt>}
      {open &&
        (command.options.length === 0 ? (
          <Txt size="small" tone="subtle">
            {t('Help_NoOptions')}
          </Txt>
        ) : (
          command.options.map((option) => (
            <View key={option.name} style={{ gap: 2 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <Txt size="small" bold>
                  {option.name}
                </Txt>
                <Badge>{t(option.required ? 'Help_Required' : 'Help_Optional')}</Badge>
              </View>
              {/* Discord fills in the name where there is no description. */}
              {option.description !== option.name && (
                <Txt size="small" tone="muted">
                  {option.description}
                </Txt>
              )}
            </View>
          ))
        ))}
    </View>
  );
}
