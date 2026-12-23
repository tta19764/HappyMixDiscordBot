import { useQuery } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { type ReactNode, useEffect, useId, useState } from 'react';
import {
  createGameChannel,
  postEsportsWeek,
  type ServerName,
  type SettingsPage as ServerPage,
  type ServerSetting,
  saveSettings,
} from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { GameIcon } from '@/components/GameRank';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { Badge, Button, Card } from '@/components/ui';
import { Confirm, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { type T, useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Backgrounds } from './Backgrounds';
import { Bans } from './Bans';
import { OrderList, TeamList, TwitchList } from './GameLists';
import { LooksForAdmins } from './LooksForAdmins';
import { Shop } from './Shop';
import {
  beforeSave,
  current,
  edited,
  example,
  isValid,
  matches,
  releaseChannel,
  releaseServer,
  type Values,
} from './values';

/** What the controls need to know. The bot's own settings also choose among servers. */
export type Page = ServerPage & { servers?: ServerName[] };

/** Texts are named after the setting: Cfg_coins_voice and Cfg_coins_voice_Hint. Both games share theirs. */
const sectionIcons: Record<string, IconName> = {
  members: 'groups',
  leaderboard: 'leaderboard',
  events: 'events',
  clips: 'clips',
  coins: 'coin',
  soundpad: 'sound',
  esports: 'trophy',
  community: 'groups',
  logs: 'logs',
  releases: 'news',
};
const textKey = (key: string, end = '') =>
  `Cfg_${key.replace(/^(cs2|dota2)\./, 'game.').replaceAll('.', '_')}${end}` as TextKey;

const games = ['cs2', 'dota2'];

/** Parts of a section with a page of their own. */
const more: Record<string, [TextKey, TextKey, string]> = {
  members: ['Mem_Title', 'Mem_Link', 'members'],
  soundpad: ['Snd_Title', 'Snd_Link', 'sounds'],
};

export function SettingsPage() {
  const t = useText();
  const { server, session, queries } = useServer();
  const query = useQuery(queries.settings);
  const send = (changes: Values) =>
    saveSettings({ path: { guildId: server.id }, body: { changes }, throwOnError: true });
  return (
    <>
      <header className="mb-5">
        <h1 className="text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Cfg_Title')}</h1>
        <p className="mt-1 text-text-muted">{t('Cfg_Lead')}</p>
      </header>
      {session.botOwner && (
        <AppLink
          href={`/app/servers/${server.id}/developer/settings`}
          className="icon-host mb-5 flex min-h-14 items-center gap-3 rounded-card border border-border bg-surface px-4 py-2.5 transition-colors duration-120 hover:border-border-hover hover:bg-hover"
        >
          <Icon name="code" />
          <span className="flex-1 font-medium">
            {t('Bot_Title')}
            <span className="block text-small font-normal text-text-subtle">{t('Bot_Link')}</span>
          </span>
          <Icon name="chevron" className="-rotate-90" />
        </AppLink>
      )}
      <Loaded query={query}>
        {(page) => (
          <Settings
            page={page}
            send={send}
            refresh={[['settings'], ['details'], ['home'], ['navigation'], ['groups']]}
          />
        )}
      </Loaded>
    </>
  );
}

/** Settings by section, with a search and one Save for all changes. */
export function Settings({
  page,
  send,
  refresh,
}: {
  page: Page;
  send: (changes: Values) => Promise<unknown>;
  refresh: string[][];
}) {
  const t = useText();
  const { server } = useServer();
  const [edits, setEdits] = useState<Values>({});
  const [search, setSearch] = useState('');
  // A link may name a section, which is on the page only now.
  useEffect(() => document.getElementById(location.hash.slice(1))?.scrollIntoView(), []);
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
    refresh,
  });
  const leaving = useBlocker({
    shouldBlockFn: () => changed.length > 0,
    enableBeforeUnload: () => changed.length > 0,
    withResolver: true,
  });
  const words = (setting: ServerSetting) =>
    [t(textKey(setting.section)), t(textKey(setting.key)), t(textKey(setting.key, '_Hint'))].join(' ');
  const shown = search.trim() ? settings.filter((setting) => matches(words(setting), search.trim())) : settings;
  // A game has many settings: those that do nothing right now only show up in a search.
  const matters = ({ section, parent }: ServerSetting) =>
    !!search.trim() || !games.includes(section) || !parent?.startsWith(section) || values[parent] === 'true';
  const sections = [...Map.groupBy(shown.filter(matters), (setting) => setting.section)];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[14rem_minmax(0,1fr)]">
      <nav aria-label={t('Cfg_Title')} className="sticky top-6 space-y-1.5 max-lg:hidden">
        {sections.map(([section, items]) => (
          <button
            key={section}
            type="button"
            onClick={() => document.getElementById(`cfg-${section}`)?.scrollIntoView({ behavior: 'smooth' })}
            className="icon-host flex min-h-10 w-full cursor-pointer items-center gap-2.5 rounded-control border border-border bg-surface px-3 py-1.5 text-left text-small font-medium text-text-muted transition-colors duration-120 hover:border-border-hover hover:bg-hover hover:text-text"
          >
            {games.includes(section) ? (
              <GameIcon game={section === 'cs2' ? 'cs2' : 'dota'} className="size-5 shrink-0 rounded-control" />
            ) : (
              <Icon name={sectionIcons[section] ?? 'settings'} className="shrink-0" />
            )}
            <span className="min-w-0 flex-1">{t(textKey(section))}</span>
            {items.some((setting) => setting.key in edits) && (
              <span aria-hidden="true" className="size-2 rounded-full bg-brand" />
            )}
          </button>
        ))}
      </nav>
      <div className="min-w-0 space-y-4">
        <label className="relative block">
          <span className="sr-only">{t('Cfg_Search')}</span>
          <Icon name="search" className="absolute top-1/2 left-3 -translate-y-1/2 text-text-subtle" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={t('Cfg_Search')}
            className={cn(inputClass, 'pl-10')}
          />
        </label>
        {sections.length === 0 && <Empty title={t('Cfg_None', search.trim())} body={t('Cfg_NoneBody')} />}
        {sections.map(([section, items]) => (
          <Card
            key={section}
            id={`cfg-${section}`}
            role="region"
            aria-labelledby={`cfg-${section}-title`}
            className="page-in scroll-mt-6 p-4 md:p-5"
          >
            <h2 id={`cfg-${section}-title`} className="mb-1 flex items-center gap-2 text-heading font-semibold">
              {games.includes(section) && (
                <GameIcon game={section === 'cs2' ? 'cs2' : 'dota'} className="size-6 rounded-control" />
              )}
              {t(textKey(section))}
            </h2>
            <ul className="divide-y divide-border">
              {items.map((setting) => (
                <li key={setting.key} className="py-3">
                  {setting.key === 'coins.looks' && <h3 className="pt-1 pb-3 font-semibold">{t('Cfg_Looks')}</h3>}
                  <Row
                    page={page}
                    setting={setting}
                    values={values}
                    onChange={(value) => setEdits((before) => edited(settings, before, setting.key, value))}
                  />
                </li>
              ))}
            </ul>
            {section === 'esports' && !search.trim() && <PostWeek unsaved={changed.length > 0} />}
            {section === 'coins' && !search.trim() && (
              <>
                <LooksForAdmins values={values} />
                <Backgrounds />
                <Shop page={page} />
              </>
            )}
            {section === 'soundpad' && !search.trim() && <Bans page={page} />}
            {more[section] && !search.trim() && (
              <AppLink
                href={`/app/servers/${server.id}/settings/${more[section][2]}`}
                className="mt-2 flex min-h-11 items-center gap-3 border-border border-t pt-3 font-medium hover:underline"
              >
                <span className="flex-1">
                  {t(more[section][0])}
                  <span className="block text-small font-normal text-text-subtle">{t(more[section][1])}</span>
                </span>
                <Icon name="chevron" className="-rotate-90" />
              </AppLink>
            )}
          </Card>
        ))}
        {changed.length > 0 && (
          <Card className="page-in sticky bottom-4 z-10 flex flex-wrap items-center gap-3 border-border-strong p-3 pl-4 shadow-lg max-md:bottom-22">
            <p role="status" className="flex-1 font-medium">
              {t('Set_Unsaved')}
            </p>
            <Button onClick={() => setEdits({})} busy={save.isPending}>
              {t('Set_Discard')}
            </Button>
            <Button
              variant="primary"
              onClick={() => save.mutate(edits)}
              busy={save.isPending}
              disabled={changed.some((setting) => !isValid(setting, values[setting.key] ?? ''))}
            >
              {t('Plan_Save')}
            </Button>
          </Card>
        )}
      </div>
      <Confirm
        open={leaving.status === 'blocked'}
        close={() => leaving.reset?.()}
        title={t('Set_LeaveTitle')}
        action={t('Set_LeaveAction')}
        onConfirm={() => leaving.proceed?.()}
      >
        <p>{t('Cfg_LeaveBody')}</p>
      </Confirm>
    </div>
  );
}

interface RowProps {
  page: Page;
  setting: ServerSetting;
  values: Values;
  onChange: (value: string) => void;
}

function Row({ page, setting, values, onChange }: RowProps) {
  const t = useText();
  const id = useId();
  const value = values[setting.key] ?? setting.value;
  const label = t(textKey(setting.key));
  // The channels are those of the saved server.
  const otherServer =
    setting.key === releaseChannel &&
    values[releaseServer] !== page.settings.find(({ key }) => key === releaseServer)?.value;
  const blocked = otherServer
    ? releaseServer
    : setting.parent && values[setting.parent] !== 'true'
      ? setting.parent
      : undefined;
  const wrong = !blocked && !isValid(setting, value);
  const hint = otherServer
    ? t('Cfg_SaveServerFirst')
    : blocked
      ? t('Cfg_NeedsParent', t(textKey(blocked)))
      : t(textKey(setting.key, '_Hint'), example(setting.key, values) ?? '');
  const reset = value !== setting.default && (
    <div className="mt-1.5 flex flex-wrap items-center gap-2 text-small">
      <Badge>{t('Cfg_Changed')}</Badge>
      <button
        type="button"
        onClick={() => onChange(setting.default)}
        className="min-h-8 text-text-muted underline hover:text-text"
      >
        {t('Cfg_Reset', valueText(t, page, setting))}
        <span className="sr-only"> · {label}</span>
      </button>
    </div>
  );
  if (setting.kind === 'toggle')
    return (
      <>
        <Toggle
          label={label}
          hint={hint}
          checked={value === 'true'}
          disabled={!!blocked}
          onChange={(on) => onChange(String(on))}
        />
        {reset}
      </>
    );
  const wide = ['teams', 'twitchChannels', 'order', 'teamNames'].includes(setting.kind);
  return (
    <div className={cn('grid items-start gap-x-6 gap-y-2', !wide && 'md:grid-cols-[minmax(0,1fr)_17rem]')}>
      <div className={cn('min-w-0', blocked && 'opacity-45')}>
        <label htmlFor={id} className="block font-medium">
          {label}
        </label>
        <p id={`${id}-hint`} className="text-small text-text-subtle">
          {hint}
        </p>
      </div>
      <div className="min-w-0">
        <Control
          id={id}
          page={page}
          setting={setting}
          label={label}
          value={value}
          disabled={!!blocked}
          wrong={wrong}
          onChange={onChange}
        />
        {wrong && (
          <p role="alert" className="mt-1 text-small text-danger">
            {setting.kind === 'number'
              ? t('Cfg_WrongNumber', setting.min ?? 0, setting.max ?? 0)
              : t(
                  setting.kind === 'teamNames'
                    ? 'Cfg_WrongNames'
                    : setting.unit === 'language'
                      ? 'Cfg_WrongLanguages'
                      : 'Cfg_WrongWords',
                )}
          </p>
        )}
      </div>
      {/* The lists say themselves whether they are the usual ones. */}
      <div className={cn('md:-mt-1.5 empty:hidden', !wide && 'md:col-span-2')}>
        {!['teams', 'twitchChannels', 'teamNames'].includes(setting.kind) && reset}
      </div>
    </div>
  );
}

function Control({
  id,
  page,
  setting,
  label,
  value,
  disabled,
  wrong,
  onChange,
}: Omit<RowProps, 'values'> & { id: string; label: string; value: string; disabled: boolean; wrong: boolean }) {
  const t = useText();
  const shared = { id, disabled, 'aria-describedby': `${id}-hint` };
  const select = (children: ReactNode) => (
    <select
      {...shared}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className={cn(inputClass, 'disabled:opacity-45')}
    >
      {children}
    </select>
  );
  switch (setting.kind) {
    case 'number':
      return (
        <div className="flex items-center gap-3">
          <input
            {...shared}
            inputMode="numeric"
            value={value}
            aria-invalid={wrong}
            onChange={(event) => onChange(event.target.value.trim())}
            className={cn(inputClass, 'w-24 shrink-0 tabular-nums disabled:opacity-45', wrong && 'border-danger')}
          />
          <span className={cn('text-small text-text-subtle', disabled && 'opacity-45')}>
            {setting.unit && `${t(textKey(`Unit.${setting.unit}`))} · `}
            {t('Cfg_Range', setting.min ?? 0, setting.max ?? 0)}
          </span>
        </div>
      );
    case 'choice':
      return select(
        setting.choices?.map((choice) => (
          <option key={choice} value={choice}>
            {choiceText(t, page, setting, choice)}
          </option>
        )),
      );
    case 'channel':
      return (
        <>
          {select(
            <>
              <option value="">{noChannel(t, page, setting)}</option>
              {value && !page.channels.some((channel) => channel.id === value) && (
                <option value={value}>{t('Cfg_ChannelGone')}</option>
              )}
              {page.channels.map((channel) => (
                <option key={channel.id} value={channel.id}>
                  #{channel.name}
                </option>
              ))}
            </>,
          )}
          {games.includes(setting.section) && !value && <NewChannel game={setting.section} />}
        </>
      );
    case 'timeZone':
      return select(
        [...new Set([value, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((zone) => (
          <option key={zone}>{zone}</option>
        )),
      );
    case 'role':
      return select(
        <>
          <option value="">{t('Cfg_NoPing')}</option>
          {value && !page.roles.some((role) => role.id === value) && <option value={value}>{t('Cfg_RoleGone')}</option>}
          {page.roles.map((role) => (
            <option key={role.id} value={role.id}>
              {role.name}
            </option>
          ))}
        </>,
      );
    case 'teams':
      return <TeamList {...{ setting, value, label, onChange }} known={page.teams} />;
    case 'twitchChannels':
      return <TwitchList {...{ setting, value, label, onChange }} />;
    case 'order':
      return <OrderList {...{ setting, value, label, onChange }} />;
    case 'words':
      return (
        <input
          {...shared}
          value={value}
          aria-invalid={wrong}
          spellCheck={false}
          onChange={(event) => onChange(event.target.value)}
          className={cn(inputClass, 'disabled:opacity-45', wrong && 'border-danger')}
        />
      );
    case 'teamNames':
      return value === 'default' ? (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-small text-text-muted">{t('Cfg_NamesUsual')}</span>
          <Button onClick={() => onChange(setting.inherited ?? '')}>{t('Cfg_NamesOwn')}</Button>
        </div>
      ) : (
        <div className="max-w-md space-y-2">
          <textarea
            {...shared}
            rows={5}
            value={value}
            aria-invalid={wrong}
            spellCheck={false}
            placeholder="NAVI=3216"
            onChange={(event) => onChange(event.target.value)}
            className={cn(inputClass, 'h-auto py-2 font-mono', wrong && 'border-danger')}
          />
          <Button onClick={() => onChange('default')}>{t('Cfg_NamesReset')}</Button>
        </div>
      );
    default: {
      const chosen = value.split(',').filter(Boolean);
      return (
        <div className="space-y-2">
          {chosen.length > 0 && (
            <ul className="flex flex-wrap gap-1.5">
              {chosen.map((role) => {
                const known = page.roles.find((item) => item.id === role);
                const name = known?.name ?? `@${role}`;
                return (
                  <li key={role}>
                    <button
                      type="button"
                      aria-label={t('Cfg_RemoveRole', name)}
                      onClick={() => onChange(chosen.filter((item) => item !== role).join(','))}
                      className="flex min-h-8 items-center gap-2 rounded-control border border-border-strong bg-surface-2 px-2.5 text-small hover:bg-hover max-md:min-h-11"
                    >
                      <span
                        aria-hidden="true"
                        className="size-2.5 rounded-full bg-text-subtle"
                        style={known?.color ? { background: known.color } : undefined}
                      />
                      {name}
                      <Icon name="close" className="size-3.5" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          <select
            {...shared}
            value=""
            onChange={(event) => onChange([...chosen, event.target.value].join(','))}
            className={inputClass}
          >
            <option value="">{t('Cfg_AddRole')}</option>
            {page.roles
              .filter((role) => !chosen.includes(role.id))
              .map((role) => (
                <option key={role.id} value={role.id}>
                  {role.name}
                </option>
              ))}
          </select>
        </div>
      );
    }
  }
}

const languages: Record<string, string> = { en: 'English', uk: 'Українська', ru: 'Русский' };
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function choiceText(t: T, page: Page, setting: ServerSetting, choice: string) {
  if (setting.key === releaseServer)
    return (
      page.servers?.find(({ id }) => id === choice)?.name ?? t(choice === '0' ? 'Cfg_OnlyServer' : 'Cfg_ServerGone')
    );
  if (setting.key.endsWith('.language'))
    return choice ? (languages[choice] ?? choice) : t('Cfg_LanguageUsual', languages[setting.inherited ?? ''] ?? '');
  const day = weekdays.indexOf(choice);
  if (day < 0) return t(textKey(`${setting.key}.${choice}`));
  // 1 January 2023 was a Sunday.
  return new Intl.DateTimeFormat(t.language, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + day));
}

/** What happens while no channel is chosen. */
function noChannel(t: T, page: Page, { key }: ServerSetting) {
  if (key === releaseChannel) return t('Cfg_NoReleases');
  if (key === 'coins.penaltyChannel') return t('Cfg_NoChannel');
  if (key.endsWith('2.channel')) return t('Cfg_ServerChannel');
  if (key === 'esports.weeklyChannel') return t('Cfg_AnnouncementChannel');
  return page.defaultChannel ? t('Cfg_BotDefaultNamed', page.defaultChannel) : t('Cfg_BotDefault');
}

/** A setting's default in words. */
function valueText(t: T, page: Page, setting: ServerSetting) {
  const value = setting.default;
  switch (setting.kind) {
    case 'toggle':
      return t(value === 'true' ? 'Cfg_On' : 'Cfg_Off');
    case 'choice':
      return choiceText(t, page, setting, value);
    case 'channel':
      return noChannel(t, page, setting);
    case 'roles':
      return t('Cfg_NoRoles');
    case 'role':
      return t('Cfg_NoPing');
    case 'order':
      return t('Cfg_OrderUsual');
    default:
      return value;
  }
}

/** Makes the game's own channel in Discord and uses it at once. */
function NewChannel({ game }: { game: string }) {
  const t = useText();
  const { server } = useServer();
  const create = useChange({
    send: () => createGameChannel({ path: { guildId: server.id, game }, throwOnError: true }),
    done: () => t('Cfg_ChannelMade', `${game}-announcements`),
    refresh: [['settings']],
  });
  return (
    <button
      type="button"
      onClick={() => create.mutate()}
      disabled={create.isPending}
      className="mt-1 min-h-8 text-left text-small text-text-muted underline hover:text-text disabled:opacity-45 max-md:min-h-11"
    >
      {t('Cfg_ChannelMake', `${game}-announcements`)}
    </button>
  );
}

function PostWeek({ unsaved }: { unsaved: boolean }) {
  const t = useText();
  const { server } = useServer();
  const [asking, setAsking] = useState(false);
  const [posted, setPosted] = useState<number>();
  const post = useChange({
    send: async () => setPosted((await postEsportsWeek({ path: { guildId: server.id }, throwOnError: true })).data),
    refresh: [],
  });
  return (
    <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-border border-t pt-4 pb-2">
      <div className="min-w-0 flex-1 basis-60">
        <h3 className="font-medium">{t('Cfg_WeekNow')}</h3>
        <p role="status" className="text-small text-text-subtle">
          {unsaved
            ? t('Cfg_WeekSaveFirst')
            : posted === undefined
              ? t('Cfg_WeekNowHint')
              : t(posted ? 'Cfg_WeekPosted' : 'Cfg_WeekNothing', posted)}
        </p>
      </div>
      <Button onClick={() => setAsking(true)} busy={post.isPending} disabled={unsaved}>
        {t('Cfg_WeekPost')}
      </Button>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Cfg_WeekAsk')}
        action={t('Cfg_WeekPost')}
        onConfirm={() => {
          setAsking(false);
          post.mutate();
        }}
      >
        <p>{t('Cfg_WeekNowHint')}</p>
      </Confirm>
    </div>
  );
}
