import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Fold, PageHead, Tabs } from '@/admin/parts';
import type { CommandGroup, SlashCommand } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge } from '@/components/ui';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { Empty, inputClass, Loaded } from '@/plan/parts';
import { areasFor, homeHref } from './nav';
import { useServer } from './ServerContext';

const start: [TextKey, TextKey, IconName, string][] = [
  ['Help_Start1', 'Help_Start1Body', 'availability', 'availability'],
  ['Help_Start2', 'Help_Start2Body', 'groups', 'groups'],
  ['Help_Start3', 'Help_Start3Body', 'games', 'my-games'],
];

/** What each page is for, and the bot's Discord commands. */
export function HelpPage({ tab }: { tab: string | undefined }) {
  const t = useText();
  const open = tab === 'commands' ? tab : undefined;
  return (
    <>
      <PageHead title={t('Help')} lead={t('Help_Lead')} />
      <Tabs
        label={t('Help')}
        page="help"
        open={open}
        items={[{ label: t('Help_Pages') }, { key: 'commands', label: t('Help_Commands') }]}
      />
      <div key={open ?? 'pages'} className="page-in">
        {open ? <Commands /> : <Pages />}
      </div>
    </>
  );
}

const card =
  'icon-host flex h-full items-start gap-3 rounded-card border border-border bg-surface p-4 transition-colors duration-120 hover:border-border-hover hover:bg-hover';

function Pages() {
  const t = useText();
  const { server, session } = useServer();
  return (
    <div className="space-y-7">
      <section>
        <h2 className="mb-3 text-heading font-semibold">{t('Help_Start')}</h2>
        <ol className="grid gap-3 md:grid-cols-3">
          {start.map(([title, body, icon, page], index) => (
            <li key={title}>
              <AppLink href={`${homeHref(server.id)}/${page}`} className={card}>
                <span className="grid size-9 shrink-0 place-items-center rounded-control bg-mint-tint text-mint">
                  <Icon name={icon} />
                </span>
                <span className="min-w-0">
                  <span className="block font-medium">
                    {index + 1}. {t(title)}
                  </span>
                  <span className="block text-small text-text-muted">{t(body)}</span>
                </span>
              </AppLink>
            </li>
          ))}
        </ol>
      </section>
      {areasFor(server.id, server.administrator, session.botOwner).map((area) => (
        <section key={area.key}>
          <h2 className="mb-3 text-heading font-semibold">{t(area.label)}</h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {area.pages.map((page) => (
              <li key={page.href}>
                <AppLink href={page.href} className={card}>
                  <Icon name={page.icon} className="mt-0.5 shrink-0 text-text-muted" />
                  <span className="min-w-0 flex-1">
                    <span className="block font-medium">{t(page.label)}</span>
                    <span className="block text-small text-text-muted">{t(page.help)}</span>
                  </span>
                  <Icon name="next" className="mt-0.5 shrink-0 text-text-subtle" />
                </AppLink>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}

const matches = (command: SlashCommand, text: string) =>
  `${command.path} ${command.description}`.toLocaleLowerCase().includes(text);

function Commands() {
  const t = useText();
  const { queries } = useServer();
  const [search, setSearch] = useState('');
  const text = search.trim().toLocaleLowerCase().replace(/^\//, '');
  return (
    <>
      <input
        type="search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
        placeholder={t('Help_FindCommand')}
        aria-label={t('Help_FindCommand')}
        className={`${inputClass} mb-6`}
      />
      <Loaded query={useQuery(queries.commands)} skeleton="h-96">
        {(groups) => {
          const found = groups
            .map((group) => ({ ...group, commands: group.commands.filter((command) => matches(command, text)) }))
            .filter((group) => group.commands.length > 0);
          return found.length === 0 ? (
            <Empty title={t('Help_NoCommand')} body={t('Help_NoCommandBody')} />
          ) : (
            <div className="space-y-7">
              {found.map((group) => (
                <Group key={group.name} group={group} />
              ))}
            </div>
          );
        }}
      </Loaded>
    </>
  );
}

function Group({ group }: { group: CommandGroup }) {
  const t = useText();
  return (
    <section>
      <h2 className="text-heading font-semibold">
        {group.name === 'general' ? t('Help_General') : <span className="font-mono">/{group.name}</span>}
      </h2>
      <p className="mb-3 max-w-prose text-small text-text-muted">{group.about}</p>
      <div className="space-y-2">
        {group.commands.map((command) => (
          <Fold
            key={command.path}
            title={<span className="font-mono text-small">/{command.path}</span>}
            hint={command.description}
          >
            {command.details && <p>{command.details}</p>}
            {command.options.length > 0 ? (
              <dl className="divide-y divide-border">
                {command.options.map((option) => (
                  <div key={option.name} className="py-2">
                    <dt className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-small">{option.name}</span>
                      <Badge>{t(option.required ? 'Help_Required' : 'Help_Optional')}</Badge>
                    </dt>
                    {/* Discord fills in the name where there is no description. */}
                    {option.description !== option.name && (
                      <dd className="text-small text-text-muted">{option.description}</dd>
                    )}
                  </div>
                ))}
              </dl>
            ) : (
              <p className="text-small text-text-subtle">{t('Help_NoOptions')}</p>
            )}
          </Fold>
        ))}
      </div>
    </section>
  );
}
