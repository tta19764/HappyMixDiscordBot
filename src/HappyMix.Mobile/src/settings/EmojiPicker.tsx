import { useState } from 'react';
import { Pressable, View } from 'react-native';
import type { ServerEmoji } from '@/api/generated';
import { emojiGroups, findEmoji, pastedEmoji } from '@/settings/emoji';
import { Select } from '../pickers';
import { Emoji } from '../SoundPicture';
import { useText } from '../server';
import { useColors } from '../theme';
import { Button, IconButton, Input, Sheet, Txt } from '../ui';

/** The chosen emoji and, once opened, all of them by kind with a search. */
export function EmojiPicker({
  value,
  onChange,
  own,
}: {
  value: string;
  onChange: (emoji: string) => void;
  own: ServerEmoji[];
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ gap: 6 }}>
      <Txt size="small" bold>
        {t('Snd_Emoji')}
      </Txt>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
        {value !== '' && <Emoji text={value} />}
        <Button style={{ flex: 1 }} icon={value ? 'pencil' : 'plus'} onPress={() => setOpen(true)}>
          {t('Snd_EmojiPick')}
        </Button>
        {value !== '' && <IconButton icon="close" label={t('Snd_EmojiClear')} onPress={() => onChange('')} />}
      </View>
      <Txt size="caption" tone="subtle">
        {t('Snd_EmojiHint')}
      </Txt>
      {open && (
        <Sheet open close={() => setOpen(false)} title={t('Snd_EmojiPick')}>
          <List
            value={value}
            own={own}
            pick={(emoji) => {
              onChange(emoji);
              setOpen(false);
            }}
          />
        </Sheet>
      )}
    </View>
  );
}

const step = 96;

function List({ value, own, pick }: { value: string; own: ServerEmoji[]; pick: (emoji: string) => void }) {
  const t = useText();
  const colors = useColors();
  const [search, setSearch] = useState('');
  const [group, setGroup] = useState('popular');
  const [most, setMost] = useState(step);
  const groups = emojiGroups(own);
  const typed = search.trim();
  const pasted = pastedEmoji(typed);
  const shown = pasted ? [] : typed ? findEmoji(own, typed) : (groups[group] ?? []);
  return (
    <View style={{ gap: 12 }}>
      <Input label={t('Snd_EmojiSearch')} value={search} onChangeText={setSearch} autoCapitalize="none" />
      {!typed && (
        <View style={{ flexDirection: 'row' }}>
          <Select
            label={t('Snd_EmojiGroups')}
            value={group}
            onChange={(next) => {
              setGroup(next);
              setMost(step);
            }}
            options={Object.entries(groups).map(([name, [first]]) => ({
              value: name,
              label: t(`Snd_Emoji_${name}` as 'Snd_Emoji_popular'),
              before: first && <Emoji text={first.text} />,
            }))}
          />
        </View>
      )}
      {pasted && <Button onPress={() => pick(pasted)}>{t('Snd_EmojiUse', pasted)}</Button>}
      {!pasted && shown.length === 0 && <Txt tone="muted">{t('Snd_EmojiNothing')}</Txt>}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {shown.slice(0, most).map(({ text, name }) => (
          <Pressable
            key={text}
            accessibilityRole="button"
            accessibilityLabel={name}
            accessibilityState={{ selected: text === value }}
            onPress={() => pick(text)}
            style={{
              width: 48,
              height: 48,
              borderRadius: 8,
              alignItems: 'center',
              justifyContent: 'center',
              borderWidth: 2,
              borderColor: text === value ? colors.mint : 'transparent',
            }}
          >
            <Emoji text={text} />
          </Pressable>
        ))}
      </View>
      {shown.length > most && <Button onPress={() => setMost(most + step * 2)}>{t('Mg_More')}</Button>}
    </View>
  );
}
