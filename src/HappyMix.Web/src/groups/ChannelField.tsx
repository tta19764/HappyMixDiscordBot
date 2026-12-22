import type { TextChannel } from '@/api/generated';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Field, inputClass } from '@/plan/parts';

interface Posting {
  enabled: boolean;
  channelId: string | null;
  language: string;
}

/** Where something is posted and in which language. A new channel is named after the group or event. */
export function ChannelField({
  value,
  channelName,
  channels,
  onChange,
}: {
  value: Posting;
  /** The saved channel, which may not be in the list. */
  channelName: string | null;
  channels: TextChannel[];
  onChange: (part: Partial<Posting>, create?: boolean) => void;
}) {
  const t = useText();
  const { enabled, channelId, language } = value;
  const known = channels.some((item) => item.id === channelId);
  return (
    <div className="grid gap-3 md:grid-cols-[1fr_auto]">
      <Field label={t('Note_Channel')} hint={t('Note_ChannelHint')}>
        <select
          value={enabled ? (channelId ?? '') : ''}
          onChange={({ target }) =>
            target.value === 'new'
              ? onChange({ enabled: true }, true)
              : onChange(target.value ? { enabled: true, channelId: target.value } : { enabled: false })
          }
          className={inputClass}
        >
          <option value="">{t('Note_DontPost')}</option>
          <option value="new">{t('Note_NewChannel')}</option>
          {enabled && channelId && !known && (
            <option value={channelId}>{channelName ? `#${channelName}` : t('Note_LostChannel')}</option>
          )}
          {channels.map((item) => (
            <option key={item.id} value={item.id}>
              #{item.name}
            </option>
          ))}
        </select>
      </Field>
      <Field label={t('Note_Language')}>
        <select
          value={language}
          disabled={!enabled}
          onChange={(event) => onChange({ language: event.target.value })}
          className={inputClass}
        >
          <option value="en">English</option>
          <option value="uk">Українська</option>
          <option value="ru">Русский</option>
        </select>
      </Field>
    </div>
  );
}

export type Option = [value: string, label: string];

const reminders = [15, 30, 60];

/** The usual times, with the saved one when it is something else. */
export const withOwn = (minutes: number | null | undefined) =>
  [...new Set([...reminders, ...(minutes ? [minutes] : [])])].toSorted((a, b) => a - b);

/** When the channel is reminded: the server's usual time, another one, or never. */
export function ReminderField({
  minutes,
  usual,
  disabled,
  onChange,
}: {
  minutes: number | null;
  usual: number;
  disabled: boolean;
  onChange: (minutes: number | null) => void;
}) {
  const t = useText();
  return (
    <Choose
      label={t('Note_Reminders')}
      hint={t('Note_PostRemindersHint')}
      value={minutes === null ? '' : String(minutes)}
      disabled={disabled}
      onChange={(value) => onChange(value === '' ? null : Number(value))}
      options={[
        ['', t('Note_Default', usual)],
        ...withOwn(minutes).map((item): Option => [String(item), t('Note_Before', item)]),
        ['0', t('Note_Off')],
      ]}
    />
  );
}

export function Choose({
  label,
  hint,
  value,
  options,
  disabled,
  onChange,
}: {
  label: string;
  hint: string;
  value: string;
  options: Option[];
  disabled?: boolean;
  onChange: (value: string) => void;
}) {
  return (
    <label className={cn('flex min-h-11 flex-wrap items-center gap-x-4 gap-y-2 py-2', disabled && 'opacity-45')}>
      <span className="min-w-0 flex-1 basis-48">
        <span className="block font-medium">{label}</span>
        <span className="block text-small text-text-subtle">{hint}</span>
      </span>
      <select
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
        className={cn(inputClass, 'w-auto max-w-full')}
      >
        {options.map(([key, text]) => (
          <option key={key} value={key}>
            {text}
          </option>
        ))}
      </select>
    </label>
  );
}
