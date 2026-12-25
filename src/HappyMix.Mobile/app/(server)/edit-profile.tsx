import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  type BackgroundsPage,
  type MemberCard,
  type MemberCardChoices,
  type MemberCardPlace,
  type MemberCardRules,
  removeMyCardPicture,
  saveMyCard,
} from '@/api/generated';
import { frames } from '@/components/crop';
import { asSeen, cardColors, cardPicture, has, maxAbout, partIcons, parts, plain, sceneSrc } from '@/people/card';
import { useChange } from '../../src/changes';
import { type LocalPicture, middle, pickPicture, sendFile } from '../../src/files';
import { PictureMover } from '../../src/PictureMover';
import { Covering, colorValue, MiniCard } from '../../src/profile/CardHead';
import { useServer, useText } from '../../src/server';
import { useColors } from '../../src/theme';
import {
  BackButton,
  Button,
  Icon,
  Input,
  Loaded,
  Screen,
  Section,
  Segments,
  Toggle,
  Txt,
  useSource,
  useToast,
} from '../../src/ui';

/** What one's own mini profile shows, with the result above the choices. */
export default function EditProfile() {
  const t = useText();
  const { server, session, queries } = useServer();
  const query = useQuery(queries.card(session.userId));
  const [choices, setChoices] = useState<MemberCardChoices>();
  const [chosen, setChosen] = useState<LocalPicture | 'removed'>();
  const now = choices ?? query.data?.mine ?? plain;
  const save = useChange({
    parts: [['cards'], ['members', 'all']],
    send: async () => {
      const path = { guildId: server.id };
      if (chosen === 'removed') await removeMyCardPicture({ path, throwOnError: true });
      else if (chosen) await sendFile(`/api/v1/servers/${server.id}/card/picture`, chosen);
      if (choices) await saveMyCard({ path, body: now, throwOnError: true });
    },
    done: () => t('Card_Saved'),
    after: () => (router.canGoBack() ? router.back() : router.replace('/me')),
  });
  return (
    <Screen
      footer={
        <Button kind="primary" busy={save.isPending} disabled={!choices && !chosen} onPress={() => save.mutate()}>
          {t('Plan_Save')}
        </Button>
      }
    >
      <BackButton to="/me" />
      <Txt size="title">{t('Card_Mine')}</Txt>
      <Txt tone="muted">{t('Card_Lead')}</Txt>
      <Loaded query={query}>
        {(card) => <Choices card={card} now={now} onChange={setChoices} chosen={chosen} onPicture={setChosen} />}
      </Loaded>
    </Screen>
  );
}

function Choices({
  card,
  now,
  onChange,
  chosen,
  onPicture,
}: {
  card: MemberCard;
  now: MemberCardChoices;
  onChange: (choices: MemberCardChoices) => void;
  chosen: LocalPicture | 'removed' | undefined;
  onPicture: (chosen: LocalPicture | 'removed' | undefined) => void;
}) {
  const t = useText();
  const { queries } = useServer();
  const { data: backgrounds } = useQuery(queries.backgrounds);
  const about = now.about ?? '';
  // A picture that isn't sent yet shows in its own frame below.
  const seen = { ...asSeen(card, now), ...(chosen && { pictureAt: null }) };
  const banner = card.rules?.discordBanner;
  return (
    <>
      <Txt size="small" tone="subtle">
        {t('Card_Preview')}
      </Txt>
      <MiniCard card={seen} />
      <Input
        label={t('Card_About')}
        hint={t('Card_Left', maxAbout - about.length)}
        value={about}
        maxLength={maxAbout}
        placeholder={t('Card_AboutExample')}
        onChangeText={(text) => onChange({ ...now, about: text || null })}
      />
      {!!backgrounds?.own.length && (
        <Scenes
          page={backgrounds}
          value={now.scene ?? null}
          onChange={(scene) => onChange({ ...now, scene, ...(scene && { discordBanner: false }) })}
        />
      )}
      {card.rules && !seen.banner && !seen.scene && (
        <Background
          card={card}
          rules={card.rules}
          chosen={chosen}
          place={now.place ?? null}
          onPicture={onPicture}
          onPlace={(place) => onChange({ ...now, place })}
        />
      )}
      <Section title={t('Card_Where')}>
        <Segments
          value={now.full ? 'full' : 'top'}
          onChange={(value) => onChange({ ...now, full: value === 'full' })}
          options={(['top', 'full'] as const).map((value) => ({ value, label: t(`Card_Where_${value}`) }))}
        />
        <Toggle
          label={t('Card_Banner')}
          hint={t(banner ? 'Card_BannerHint' : 'Card_NoBanner')}
          value={!!now.discordBanner && !!banner}
          disabled={!banner}
          onChange={(discordBanner) => onChange({ ...now, discordBanner, ...(discordBanner && { scene: null }) })}
        />
      </Section>
      <ColorChoice
        label={t('Card_Color')}
        none={t('Card_ColorAuto')}
        value={now.color}
        id={card.userId}
        onChange={(color) => onChange({ ...now, color })}
      />
      <ColorChoice
        label={t('Card_Color2')}
        hint={t('Card_Color2Hint')}
        none={t('Card_ColorNone')}
        value={now.color2 ?? null}
        onChange={(color2) => onChange({ ...now, color2 })}
      />
      <Section title={t('Card_Shows')}>
        <Txt size="small" tone="subtle">
          {t('Card_ShowsHint')}
        </Txt>
        {parts.map((part) => (
          <View key={part} style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
            <Icon name={partIcons[part]} />
            <View style={{ flex: 1 }}>
              <Toggle
                label={t(`Card_${part}`)}
                hint={has(card, part) ? undefined : t('Card_Nothing')}
                value={!now.hidden.includes(part)}
                onChange={(on) =>
                  onChange({
                    ...now,
                    hidden: on ? now.hidden.filter((item) => item !== part) : [...now.hidden, part],
                  })
                }
              />
            </View>
          </View>
        ))}
      </Section>
    </>
  );
}

/** One's own picture or GIF and the part of it that shows. */
function Background({
  card,
  rules,
  chosen,
  place,
  onPicture,
  onPlace,
}: {
  card: MemberCard;
  rules: MemberCardRules;
  chosen: LocalPicture | 'removed' | undefined;
  place: MemberCardPlace | null;
  onPicture: (chosen: LocalPicture | 'removed' | undefined) => void;
  onPlace: (place: MemberCardPlace | null) => void;
}) {
  const t = useText();
  const toast = useToast();
  const { server } = useServer();
  const saved = useSource(card.pictureAt && cardPicture(server.id, { ...card, banner: null, scene: null })?.src);
  const source = chosen ? (chosen === 'removed' ? undefined : { uri: chosen.uri }) : saved;
  const pick = async () => {
    const picked = await pickPicture({ moving: rules.movingPictures, megabytes: rules.megabytes });
    if (!picked) return;
    if (typeof picked === 'string') {
      toast({ text: picked === 'tooLarge' ? t('Card_TooLarge', rules.megabytes) : t('Set_NotPicture'), bad: true });
      return;
    }
    if (picked.stopped) toast({ text: t('Card_StillOnly') });
    onPicture(picked.picture);
    onPlace(null);
  };
  return (
    <Section title={t('Set_Background')}>
      <Txt size="small" tone="subtle">
        {rules.movingPictures ? t('Card_MovingHint', rules.megabytes) : t('Card_PictureHint')}
      </Txt>
      {source && (
        <PictureMover
          key={source.uri}
          source={source}
          frame={frames.card}
          at={place ?? middle}
          onChange={({ x, y, zoom }) => onPlace({ x, y, zoom })}
        />
      )}
      <Button icon="up" onPress={() => void pick()}>
        {t(source ? 'Set_Another' : 'Set_Choose')}
      </Button>
      {chosen && card.pictureAt ? (
        <Button onPress={() => onPicture(undefined)}>{t('Set_Keep')}</Button>
      ) : (
        source && (
          <Button kind="danger" onPress={() => onPicture(card.pictureAt ? 'removed' : undefined)}>
            {t('Watch_Remove')}
          </Button>
        )
      )}
    </Section>
  );
}

/** Backgrounds that the server's administrators added. */
function Scenes({
  page,
  value,
  onChange,
}: {
  page: BackgroundsPage;
  value: string | null;
  onChange: (scene: string | null) => void;
}) {
  const t = useText();
  const colors = useColors();
  const { server } = useServer();
  return (
    <Section title={t('Scene_Title')}>
      <Txt size="small" tone="subtle">
        {t('Scene_Hint')}
      </Txt>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
        {[{ id: null, name: t('Scene_none') }, ...page.own].map(({ id, name }) => (
          <Pressable
            key={id ?? 'none'}
            accessibilityRole="radio"
            accessibilityState={{ checked: value === id }}
            accessibilityLabel={name}
            onPress={() => onChange(id)}
            style={{
              flexBasis: '45%',
              flexGrow: 1,
              borderWidth: 2,
              borderRadius: 8,
              borderColor: value === id ? colors.mint : colors.border,
              overflow: 'hidden',
            }}
          >
            <View
              style={{
                aspectRatio: 2,
                overflow: 'hidden',
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: colors.surface2,
              }}
            >
              {id ? <Covering src={sceneSrc(server.id, id)} /> : <Icon name="close" color={colors.subtle} />}
            </View>
            <Txt size="small" lines={1} style={{ paddingHorizontal: 10, paddingVertical: 6 }}>
              {name}
            </Txt>
          </Pressable>
        ))}
      </View>
    </Section>
  );
}

const isColor = (text: string) => /^#[0-9a-f]{6}$/i.test(text);

/** The ready colours, none, and any other one by its code. */
function ColorChoice({
  label,
  hint,
  none,
  value,
  id,
  onChange,
}: {
  label: string;
  hint?: string;
  none: string;
  value: string | null;
  /** Whose own colour "none" stands for. */
  id?: string;
  onChange: (color: string | null) => void;
}) {
  const t = useText();
  const colors = useColors();
  const own = value?.startsWith('#') ? value : undefined;
  const [text, setText] = useState(own ?? '');
  const choose = (color: string | null) => {
    setText('');
    onChange(color);
  };
  return (
    <Section title={label}>
      {hint && (
        <Txt size="small" tone="subtle">
          {hint}
        </Txt>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
        {[null, ...cardColors].map((color) => {
          const fill = color || id ? colorValue(colors, color, id ?? '') : undefined;
          return (
            <Pressable
              key={color ?? 'none'}
              accessibilityRole="radio"
              accessibilityState={{ checked: value === color }}
              accessibilityLabel={`${label}: ${color ? t(`Card_Color_${color}`) : none}`}
              onPress={() => choose(color)}
              style={{
                width: 46,
                height: 46,
                borderRadius: 10,
                borderWidth: 3,
                borderColor: value === color ? colors.text : fill ? 'transparent' : colors.border,
                padding: 2,
              }}
            >
              <View
                style={{
                  flex: 1,
                  borderRadius: 6,
                  alignItems: 'center',
                  justifyContent: 'center',
                  backgroundColor: fill,
                }}
              >
                {!color && <Icon name={id ? 'refresh' : 'close'} size={18} color={fill ? colors.bg : colors.muted} />}
              </View>
            </Pressable>
          );
        })}
      </View>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 10 }}>
        <View style={{ flex: 1 }}>
          <Input
            label={t('Card_ColorOwn')}
            value={text}
            placeholder="#7c6cf0"
            autoCapitalize="none"
            maxLength={7}
            onChangeText={(next) => {
              setText(next);
              if (isColor(next)) onChange(next.toLowerCase());
            }}
          />
        </View>
        {own && <View style={{ width: 48, height: 48, borderRadius: 8, backgroundColor: own }} />}
      </View>
    </Section>
  );
}
