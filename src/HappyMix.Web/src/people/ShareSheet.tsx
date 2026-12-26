import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import type { MemberCard } from '@/api/generated';
import { postMyProfile, removeMyProfileShare, saveMyProfileShare } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, buttonClass, Card } from '@/components/ui';
import { Confirm, Toggle } from '@/groups/parts';
import { YoursStrip } from '@/home/YoursStrip';
import { useText } from '@/lib/useText';
import { ChannelSheet } from '@/plan/ChannelSheet';
import { inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { ranksOf } from './Places';
import { ProfileHead } from './ProfileHead';
import { asShared, type SharePart, sharePartNames, shareParts } from './share';

/** Posts one's own profile in a channel, and gives a link to it that opens without signing in. */
export function ShareSheet({ card, close }: { card: MemberCard; close: () => void }) {
  const t = useText();
  const { server, queries } = useServer();
  const path = { guildId: server.id };
  const { data: share } = useQuery(queries.myShare);
  const [chosen, setChosen] = useState<readonly string[]>();
  const [asking, setAsking] = useState(false);
  const parts = chosen ?? share?.parts ?? shareParts;
  const link = share?.path && `${location.origin}${share.path}`;
  const save = useChange<readonly string[]>({
    send: (parts) => saveMyProfileShare({ path, body: { parts: [...parts] }, throwOnError: true }),
    refresh: [['share']],
    show: (parts, set) => set(queries.myShare, (share) => ({ ...share, parts: [...parts] })),
  });
  const remove = useChange({
    send: () => removeMyProfileShare({ path, throwOnError: true }),
    done: 'Share_OffDone',
    refresh: [['share']],
  });
  const seen = asShared(card, parts);
  const ranks = ranksOf(seen);
  const change = (part: SharePart, on: boolean) => {
    const next = shareParts.filter((item) => (item === part ? on : parts.includes(item)));
    setChosen(next);
    // Without a link there is nothing to change yet.
    if (link) save.mutate(next);
  };
  const copy = () =>
    navigator.clipboard.writeText(link ?? '').then(
      () => void toast.success(t('Mbr_LinkCopied')),
      () => void toast.error(t('Mbr_LinkNotCopied')),
    );
  return (
    <ChannelSheet
      title={t('Share_Title')}
      lead={t('Share_Lead')}
      send={(channelId) => postMyProfile({ path, body: { channelId, parts: [...parts] }, throwOnError: true })}
      refresh={[['share']]}
      close={close}
    >
      <div className="mb-6 space-y-6">
        <section aria-label={t('Card_Preview')} className="space-y-3">
          <Card className="overflow-hidden">
            <ProfileHead card={seen} heading="p" />
          </Card>
          {(ranks.dota || ranks.cs2 || ranks.lol) && <YoursStrip data={ranks} label="Prof_Ranks" still />}
        </section>
        <section>
          <h3 className="font-semibold">{t('Share_Shows')}</h3>
          <div className="divide-y divide-border">
            {shareParts.map((part) => (
              <Toggle
                key={part}
                label={t(sharePartNames[part])}
                checked={parts.includes(part)}
                disabled={!share}
                onChange={(on) => change(part, on)}
              />
            ))}
          </div>
          <p className="mt-2 text-small text-text-subtle">{t('Share_Never')}</p>
        </section>
        <section>
          <h3 className="mb-2 font-semibold">{t('Share_Link')}</h3>
          {link ? (
            <>
              <div className="flex gap-2">
                <input
                  readOnly
                  value={link}
                  aria-label={t('Share_Link')}
                  onFocus={(event) => event.target.select()}
                  className={inputClass}
                />
                <Button onClick={copy} className="shrink-0">
                  {t('Mbr_CopyLink')}
                </Button>
              </div>
              <div className="mt-2 flex flex-wrap gap-2">
                <a href={link} target="_blank" rel="noreferrer" className={buttonClass()}>
                  <Icon name="external" />
                  {t('Share_Look')}
                </a>
                <Button onClick={() => setAsking(true)}>{t('Share_Off')}</Button>
              </div>
            </>
          ) : (
            <>
              <p className="mb-2 text-small text-text-subtle">{t('Share_NoLink')}</p>
              <Button busy={save.isPending} disabled={!share} onClick={() => save.mutate(parts)}>
                <Icon name="share" />
                {t('Share_Make')}
              </Button>
            </>
          )}
        </section>
        <h3 className="-mb-3 font-semibold">{t('Clp_Post')}</h3>
      </div>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Share_OffAsk')}
        action={t('Share_Off')}
        onConfirm={() => {
          setAsking(false);
          remove.mutate();
        }}
      >
        <p>{t('Share_OffHint')}</p>
      </Confirm>
    </ChannelSheet>
  );
}
