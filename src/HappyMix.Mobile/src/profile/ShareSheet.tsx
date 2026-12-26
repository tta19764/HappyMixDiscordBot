import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { Share, View } from 'react-native';
import { type MemberCard, postMyProfile, removeMyProfileShare, saveMyProfileShare } from '@/api/generated';
import { asShared, type SharePart, sharePartNames, shareParts } from '@/people/share';
import { ChannelSheet } from '../ChannelSheet';
import { useChange } from '../changes';
import { Badges, RankFacts } from '../person';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useSettings } from '../session';
import { Button, Confirm, Toggle, Txt } from '../ui';
import { CardHead } from './CardHead';

/** Posts one's own profile in a channel, and gives a link to it that opens without signing in. */
export function ShareSheet({ card, close }: { card: MemberCard; close: () => void }) {
  const t = useText();
  const { site } = useSettings();
  const { server, queries } = useServer();
  const path = { guildId: server.id };
  const { data: share } = useQuery(queries.myShare);
  const [chosen, setChosen] = useState<readonly string[]>();
  const [asking, setAsking] = useState(false);
  const parts = chosen ?? share?.parts ?? shareParts;
  const link = share?.path && `${site}${share.path}`;
  const save = useChange<readonly string[]>({
    parts: [['share']],
    send: (parts) => saveMyProfileShare({ path, body: { parts: [...parts] }, throwOnError: true }),
  });
  const remove = useChange({
    parts: [['share']],
    send: () => removeMyProfileShare({ path, throwOnError: true }),
    done: () => t('Share_OffDone'),
    after: () => setAsking(false),
  });
  const change = (part: SharePart, on: boolean) => {
    const next = shareParts.filter((item) => (item === part ? on : parts.includes(item)));
    setChosen(next);
    // Without a link there is nothing to change yet.
    if (link) save.mutate(next);
  };
  const seen = asShared(card, parts);
  return (
    <ChannelSheet
      title={t('Share_Title')}
      lead={t('Share_Lead')}
      parts={[['share']]}
      send={(channelId) => postMyProfile({ path, body: { channelId, parts: [...parts] }, throwOnError: true })}
      close={close}
    >
      <CardHead card={seen} shape="wide">
        <Badges card={seen} roles={12} />
        <RankFacts card={seen} />
      </CardHead>
      <View>
        <Txt bold>{t('Share_Shows')}</Txt>
        {shareParts.map((part) => (
          <Toggle
            key={part}
            label={t(sharePartNames[part])}
            value={parts.includes(part)}
            disabled={!share}
            onChange={(on) => change(part, on)}
          />
        ))}
        <Txt size="small" tone="subtle">
          {t('Share_Never')}
        </Txt>
      </View>
      <View style={{ gap: 8 }}>
        <Txt bold>{t('Share_Link')}</Txt>
        {link ? (
          <>
            <Txt size="small" selectable>
              {link}
            </Txt>
            <Button icon="share" onPress={() => void Share.share({ message: link })}>
              {t('Share_Send')}
            </Button>
            <Button icon="external" onPress={() => visit(link)}>
              {t('Share_Look')}
            </Button>
            <Button icon="close" onPress={() => setAsking(true)}>
              {t('Share_Off')}
            </Button>
          </>
        ) : (
          <>
            <Txt size="small" tone="subtle">
              {t('Share_NoLink')}
            </Txt>
            <Button icon="share" busy={save.isPending} disabled={!share} onPress={() => save.mutate(parts)}>
              {t('Share_Make')}
            </Button>
          </>
        )}
      </View>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Share_OffAsk')}
        body={t('Share_OffHint')}
        action={t('Share_Off')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
      <Txt bold>{t('Clp_Post')}</Txt>
    </ChannelSheet>
  );
}
