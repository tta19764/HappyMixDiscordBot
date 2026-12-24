import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import {
  type BackgroundsPage,
  type MemberCard,
  type MemberCardChoices,
  removeMyCardPicture,
  saveMyCard,
} from '@/api/generated';
import { asSeen, cardColors, has, maxAbout, partIcons, parts, plain, sceneSrc } from '@/people/card';
import { useChange } from '../../src/changes';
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
  SiteButton,
  Toggle,
  Txt,
} from '../../src/ui';

/** What one's own mini profile shows, with the result above the choices. */
export default function EditProfile() {
  const t = useText();
  const { server, session, queries } = useServer();
  const query = useQuery(queries.card(session.userId));
  const [choices, setChoices] = useState<MemberCardChoices>();
  const [withoutPicture, setWithoutPicture] = useState(false);
  const now = choices ?? query.data?.mine ?? plain;
  const save = useChange({
    parts: [['cards']],
    send: async () => {
      const path = { guildId: server.id };
      if (withoutPicture) await removeMyCardPicture({ path, throwOnError: true });
      if (choices) await saveMyCard({ path, body: now, throwOnError: true });
    },
    done: () => t('Card_Saved'),
    after: () => (router.canGoBack() ? router.back() : router.replace('/me')),
  });
  return (
    <Screen
      footer={
        <Button
          kind="primary"
          busy={save.isPending}
          disabled={!choices && !withoutPicture}
          onPress={() => save.mutate()}
        >
          {t('Plan_Save')}
        </Button>
      }
    >
      <BackButton to="/me" />
      <Txt size="title">{t('Card_Mine')}</Txt>
      <Txt tone="muted">{t('Card_Lead')}</Txt>
      <Loaded query={query}>
        {(card) => (
          <Choices
            card={card}
            now={now}
            onChange={setChoices}
            withoutPicture={withoutPicture}
            onPicture={setWithoutPicture}
          />
        )}
      </Loaded>
    </Screen>
  );
}

function Choices({
  card,
  now,
  onChange,
  withoutPicture,
  onPicture,
}: {
  card: MemberCard;
  now: MemberCardChoices;
  onChange: (choices: MemberCardChoices) => void;
  withoutPicture: boolean;
  onPicture: (without: boolean) => void;
}) {
  const t = useText();
  const { queries } = useServer();
  const { data: backgrounds } = useQuery(queries.backgrounds);
  const about = now.about ?? '';
  const seen = { ...asSeen(card, now), ...(withoutPicture && { pictureAt: null }) };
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
        <Section title={t('Set_Background')}>
          {card.pictureAt && (
            <Button icon={withoutPicture ? 'refresh' : 'close'} onPress={() => onPicture(!withoutPicture)}>
              {t(withoutPicture ? 'Set_Keep' : 'Watch_Remove')}
            </Button>
          )}
          <SiteButton path="me">{t(card.pictureAt ? 'Set_Another' : 'Set_Choose')}</SiteButton>
        </Section>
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
