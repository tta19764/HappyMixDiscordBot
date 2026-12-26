import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  type BackgroundsPage,
  type MemberCard,
  type MemberCardChoices,
  type MemberCardLayout,
  type MemberCardRules,
  removeMyCardPicture,
  saveMyCard,
} from '@/api/generated';
import { asSeen, cardColors, cardPicture, has, maxAbout, partIcons, parts, plain, sceneSrc } from '@/people/card';
import { fromOlder, layoutFor, type Shape, suggest, withLayout } from '@/people/layout';
import { useChange } from '../../src/changes';
import { type LocalPicture, pickPicture, sendFile } from '../../src/files';
import { Badges } from '../../src/person';
import { CardHead, Covering, colorValue, MiniCard } from '../../src/profile/CardHead';
import { PictureTool, Placing } from '../../src/profile/Placing';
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
  const { server, queries } = useServer();
  const [shape, setShape] = useState<Shape>('mini');
  const { data: backgrounds } = useQuery(queries.backgrounds);
  const about = now.about ?? '';
  const seen = asSeen(card, now);
  const banner = card.rules?.discordBanner;
  const ready = !!(seen.banner || seen.scene);
  const unsaved = !chosen || ready ? undefined : chosen === 'removed' ? null : { src: chosen.uri, place: now.place };
  const shown = unsaved === undefined ? cardPicture(server.id, seen) : unsaved;
  const source = useSource(shown?.src);
  const { data: size } = useQuery({
    queryKey: ['picture', shown?.src],
    queryFn: async () => {
      const { width, height } = await Image.loadAsync(source ?? '');
      return { width, height };
    },
    enabled: !!source,
    staleTime: Number.POSITIVE_INFINITY,
  });
  // Choices from before there were layouts go on from the same part of the picture.
  const mini = seen.layout ?? fromOlder({ full: seen.full, place: ready ? null : seen.place }, size);
  const layout = layoutFor({ ...seen, layout: mini }, shape) ?? mini;
  const place = (next: MemberCardLayout) => onChange(withLayout(now, shape, next, mini));
  const over = shown && <Placing layout={layout} picture={size} onChange={place} />;
  return (
    <>
      <Txt size="small" tone="subtle">
        {t('Card_Preview')}
      </Txt>
      {shown && (
        <Segments
          value={shape}
          onChange={setShape}
          options={(['mini', 'wide'] as const).map((value) => ({ value, label: t(`Card_Shape_${value}`) }))}
        />
      )}
      {shown && shape === 'wide' ? (
        <CardHead card={seen} shape="wide" picture={unsaved} over={over}>
          <Badges card={seen} roles={12} />
        </CardHead>
      ) : (
        // Narrower than the page: a finger beside it still scrolls.
        <View style={shown && { width: '80%', alignSelf: 'center' }}>
          <MiniCard card={seen} picture={unsaved} over={over} />
        </View>
      )}
      {card.rules && !ready && (
        <Background
          card={card}
          rules={card.rules}
          chosen={chosen}
          onPicture={(picture) => {
            onPicture(picture);
            if (picture && picture !== 'removed') {
              // Faces are mostly a little above the middle.
              const next = suggest({ x: 0.5, y: 0.42 }, picture, now.layout);
              onChange({ ...withLayout(now, 'mini', next, next), wide: null });
            } else {
              // The old one comes back as it was, and without a picture there is nothing to place.
              const {
                full,
                place: older,
                layout: before,
                wide,
              } = (!picture && card.mine) || { ...plain, full: now.full };
              onChange({ ...now, full, place: older, layout: before, wide });
            }
          }}
        />
      )}
      {shown && (
        <Section title={t('Card_Tool')}>
          <PictureTool
            src={shown.src}
            layout={layout}
            onChange={place}
            onFollow={shape === 'wide' && now.wide ? () => onChange({ ...now, wide: null }) : undefined}
          />
        </Section>
      )}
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
      <Section title={t(shown ? 'Card_Banner' : 'Card_Where')}>
        {!shown && (
          <Segments
            value={now.full ? 'full' : 'top'}
            onChange={(value) => onChange({ ...now, full: value === 'full', layout: null, wide: null })}
            options={(['top', 'full'] as const).map((value) => ({ value, label: t(`Card_Where_${value}`) }))}
          />
        )}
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

/** One's own picture or GIF. */
function Background({
  card,
  rules,
  chosen,
  onPicture,
}: {
  card: MemberCard;
  rules: MemberCardRules;
  chosen: LocalPicture | 'removed' | undefined;
  onPicture: (chosen: LocalPicture | 'removed' | undefined) => void;
}) {
  const t = useText();
  const toast = useToast();
  const source = chosen ? chosen !== 'removed' : !!card.pictureAt;
  const pick = async () => {
    const picked = await pickPicture({ moving: rules.movingPictures, megabytes: rules.megabytes });
    if (!picked) return;
    if (typeof picked === 'string') {
      toast({ text: picked === 'tooLarge' ? t('Card_TooLarge', rules.megabytes) : t('Set_NotPicture'), bad: true });
      return;
    }
    if (picked.stopped) toast({ text: t('Card_StillOnly') });
    onPicture(picked.picture);
  };
  return (
    <Section title={t('Set_Background')}>
      <Txt size="small" tone="subtle">
        {rules.movingPictures ? t('Card_MovingHint', rules.megabytes) : t('Card_PictureHint')}
      </Txt>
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
