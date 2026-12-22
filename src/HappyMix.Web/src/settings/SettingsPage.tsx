import { useQuery } from '@tanstack/react-query';
import { useBlocker } from '@tanstack/react-router';
import { type ReactNode, useId, useState } from 'react';
import { type SettingsPage as Page, type ServerSetting, saveSettings } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Badge, Button, Card } from '@/components/ui';
import { Confirm, Toggle } from '@/groups/parts';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { type T, useText } from '@/lib/useText';
import { Empty, inputClass, Loaded, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { Bans } from './Bans';
import { Shop } from './Shop';
import { current, edited, example, isValid, matches, type Values } from './values';

/** Texts are named after the setting: Cfg_coins_voice and Cfg_coins_voice_Hint. */
const textKey = (key: string, end = '') => `Cfg_${key.replaceAll('.', '_')}${end}` as TextKey;

/** Parts of a section that aren't here yet. */
const older: Record<string, [TextKey, string]> = {
  members: ['Cfg_OldMembers', '/members'],
  soundpad: ['Cfg_OldSounds', '/soundpad#sounds'],
  esports: ['Cfg_OldTeams', '?tab=esports'],
};

export function SettingsPage() {
  const t = useText();
  const { queries } = useServer();
  const query = useQuery(queries.settings);
  return (
    <>
      <header className="mb-5">
        <h1 className="text-[1.375rem]/8 font-semibold md:text-[1.75rem]/9">{t('Cfg_Title')}</h1>
        <p className="mt-1 text-text-muted">{t('Cfg_Lead')}</p>
      </header>
      <Loaded query={query}>{(page) => <Settings page={page} />}</Loaded>
    </>
  );
}

function Settings({ page }: { page: Page }) {
  const t = useText();
  const { server } = useServer();
  const [edits, setEdits] = useState<Values>({});
  const [search, setSearch] = useState('');
  const { settings } = page;
  const values = current(settings, edits);
  const changed = settings.filter((setting) => setting.key in edits);
  const send = (changes: Values) =>
    saveSettings({ path: { guildId: server.id }, body: { changes }, throwOnError: true });
  const save = useChange<Values>({
    send,
    done: () => t('Plan_Saved'),
    // Read before the page is refreshed, so these are the values from before the save.
    undo: (changes) => {
      const before = Object.fromEntries(
        settings.filter(({ key }) => key in changes).map(({ key, value }) => [key, value]),
      );
      return () => send(before);
    },
    after: () => setEdits({}),
    refresh: [['settings'], ['details'], ['home'], ['navigation'], ['groups']],
  });
  const leaving = useBlocker({
    shouldBlockFn: () => changed.length > 0,
    enableBeforeUnload: () => changed.length > 0,
    withResolver: true,
  });
  const words = (setting: ServerSetting) =>
    [t(textKey(setting.section)), t(textKey(setting.key)), t(textKey(setting.key, '_Hint'))].join(' ');
  const shown = search.trim() ? settings.filter((setting) => matches(words(setting), search.trim())) : settings;
  const sections = [...Map.groupBy(shown, (setting) => setting.section)];
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label={t('Cfg_Title')} className="sticky top-6 max-lg:hidden">
        {sections.map(([section, items]) => (
          <button
            key={section}
            type="button"
            onClick={() => document.getElementById(`cfg-${section}`)?.scrollIntoView({ behavior: 'smooth' })}
            className="flex min-h-9 w-full items-center gap-2 rounded-control px-3 text-left font-medium text-text-muted hover:bg-hover hover:text-text"
          >
            <span className="flex-1">{t(textKey(section))}</span>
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
          <Card key={section} id={`cfg-${section}`} className="page-in scroll-mt-6 p-4 md:p-5">
            <h2 className="mb-1 text-heading font-semibold">{t(textKey(section))}</h2>
            <ul className="divide-y divide-border">
              {items.map((setting) => (
                <li key={setting.key} className="py-3">
                  <Row
                    page={page}
                    setting={setting}
                    values={values}
                    onChange={(value) => setEdits(edited(settings, edits, setting.key, value))}
                  />
                </li>
              ))}
            </ul>
            {section === 'coins' && !search.trim() && <Shop page={page} />}
            {section === 'soundpad' && !search.trim() && <Bans page={page} />}
            {older[section] && !search.trim() && (
              <a
                href={`/settings/${server.id}${older[section][1]}`}
                className="mt-2 flex min-h-11 items-center gap-3 border-border border-t pt-3 font-medium hover:underline"
              >
                <span className="flex-1">
                  {t(older[section][0])}
                  <span className="block text-small font-normal text-text-subtle">{t('Cfg_Old')}</span>
                </span>
                <Icon name="chevron" className="-rotate-90" />
              </a>
            )}
          </Card>
        ))}
        {changed.length > 0 && (
          <Card className="page-in sticky bottom-4 z-10 flex flex-wrap items-center gap-3 border-border-strong p-3 pl-4 shadow-lg max-md:bottom-22">
            <p role="status" className="flex-1 font-medium">
              {t('Set_Unsaved')}
            </p>
            <Button onClick={() => setEdits({})} disabled={save.isPending}>
              {t('Set_Discard')}
            </Button>
            <Button
              variant="primary"
              onClick={() => save.mutate(edits)}
              disabled={save.isPending || changed.some((setting) => !isValid(setting, values[setting.key] ?? ''))}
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
  const blocked = setting.parent && values[setting.parent] !== 'true' ? setting.parent : undefined;
  const wrong = !isValid(setting, value);
  const hint = blocked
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
  return (
    <div className="grid items-start gap-x-6 gap-y-2 md:grid-cols-[minmax(0,1fr)_17rem]">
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
          value={value}
          disabled={!!blocked}
          wrong={wrong}
          onChange={onChange}
        />
        {wrong && (
          <p role="alert" className="mt-1 text-small text-danger">
            {t('Cfg_WrongNumber', setting.min ?? 0, setting.max ?? 0)}
          </p>
        )}
      </div>
      <div className="md:col-span-2 md:-mt-1.5 empty:hidden">{reset}</div>
    </div>
  );
}

function Control({
  id,
  page,
  setting,
  value,
  disabled,
  wrong,
  onChange,
}: Omit<RowProps, 'values'> & { id: string; value: string; disabled: boolean; wrong: boolean }) {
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
            {choiceText(t, setting, choice)}
          </option>
        )),
      );
    case 'channel':
      return select(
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
      );
    case 'timeZone':
      return select(
        [...new Set([value, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((zone) => (
          <option key={zone}>{zone}</option>
        )),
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

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

function choiceText(t: T, setting: ServerSetting, choice: string) {
  const day = weekdays.indexOf(choice);
  if (day < 0) return t(textKey(`${setting.key}.${choice}`));
  // 1 January 2023 was a Sunday.
  return new Intl.DateTimeFormat(t.language, { weekday: 'long', timeZone: 'UTC' }).format(Date.UTC(2023, 0, 1 + day));
}

/** What happens while no channel is chosen. */
function noChannel(t: T, page: Page, { key }: ServerSetting) {
  if (key === 'coins.penaltyChannel') return t('Cfg_NoChannel');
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
      return choiceText(t, setting, value);
    case 'channel':
      return noChannel(t, page, setting);
    case 'roles':
      return t('Cfg_NoRoles');
    default:
      return value;
  }
}
