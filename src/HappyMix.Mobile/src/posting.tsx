import type { ReactNode } from 'react';
import { View } from 'react-native';
import type { TextChannel } from '@/api/generated';
import { Select } from './pickers';
import { useText } from './server';
import { Txt } from './ui';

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
  const lost = enabled && channelId && !channels.some((item) => item.id === channelId);
  return (
    <>
      <Labeled label={t('Note_Channel')} hint={t('Note_ChannelHint')}>
        <Select
          label={t('Note_Channel')}
          value={enabled ? (channelId ?? '') : ''}
          onChange={(id) =>
            id === 'new'
              ? onChange({ enabled: true }, true)
              : onChange(id ? { enabled: true, channelId: id } : { enabled: false })
          }
          options={[
            { value: '', label: t('Note_DontPost') },
            { value: 'new', label: t('Note_NewChannel') },
            ...(lost ? [{ value: channelId, label: channelName ? `#${channelName}` : t('Note_LostChannel') }] : []),
            ...channels.map((item) => ({ value: item.id, label: `#${item.name}` })),
          ]}
        />
      </Labeled>
      {enabled && (
        <Labeled label={t('Note_Language')}>
          <Select
            label={t('Note_Language')}
            value={language}
            onChange={(next) => onChange({ language: next })}
            options={[
              { value: 'en', label: 'English' },
              { value: 'uk', label: 'Українська' },
              { value: 'ru', label: 'Русский' },
            ]}
          />
        </Labeled>
      )}
    </>
  );
}

/** When the channel is reminded: the server's usual time, another one, or never. */
export function ReminderField({
  minutes,
  usual,
  onChange,
}: {
  minutes: number | null;
  usual: number;
  onChange: (minutes: number | null) => void;
}) {
  const t = useText();
  const times = [...new Set([15, 30, 60, ...(minutes ? [minutes] : [])])].sort((a, b) => a - b);
  return (
    <Labeled label={t('Note_Reminders')} hint={t('Note_PostRemindersHint')}>
      <Select
        label={t('Note_Reminders')}
        value={minutes === null ? '' : String(minutes)}
        onChange={(value) => onChange(value === '' ? null : Number(value))}
        options={[
          { value: '', label: t('Note_Default', usual) },
          ...times.map((item) => ({ value: String(item), label: t('Note_Before', item) })),
          { value: '0', label: t('Note_Off') },
        ]}
      />
    </Labeled>
  );
}

/** A choice with its name and a hint above it. */
export function Labeled({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <View style={{ gap: 6 }}>
      <Txt bold>{label}</Txt>
      {hint && (
        <Txt size="small" tone="subtle">
          {hint}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', gap: 8 }}>{children}</View>
    </View>
  );
}
