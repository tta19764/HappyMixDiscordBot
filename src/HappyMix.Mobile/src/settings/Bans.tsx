import { useState } from 'react';
import { allowSoundpad, banFromSoundpad, type SettingsPage } from '@/api/generated';
import { useChange } from '../changes';
import { PeoplePicker } from '../pickers';
import { useServer, useText } from '../server';
import { Button, IconButton, Input, PersonRow, Section, Sheet, Txt } from '../ui';

/** Members who may not use the soundpad. */
export function Bans({ page }: { page: SettingsPage }) {
  const t = useText();
  const { server, person } = useServer();
  const [adding, setAdding] = useState(false);
  const [who, setWho] = useState<string[]>([]);
  const [reason, setReason] = useState('');
  const [member = ''] = who;
  const path = (userId: string) => ({ guildId: server.id, userId });
  const ban = (userId: string, why?: string | null) =>
    banFromSoundpad({ path: path(userId), body: { reason: why || null }, throwOnError: true });
  const allow = (userId: string) => allowSoundpad({ path: path(userId), throwOnError: true });
  const parts = [['settings'], ['soundpad']];
  const add = useChange<string>({
    send: (id) => ban(id, reason.trim()),
    done: (id) => t('Cfg_BanDone', person(id).name),
    undo: (id) => () => allow(id),
    after: () => {
      setWho([]);
      setReason('');
      setAdding(false);
    },
    parts,
  });
  const remove = useChange<SettingsPage['soundpadBans'][number]>({
    send: ({ userId }) => allow(userId),
    done: ({ userId }) => t('Cfg_BanLifted', person(userId).name),
    undo: (old) => () => ban(old.userId, old.reason),
    parts,
  });
  return (
    <Section title={t('Cfg_Bans')}>
      <Txt size="small" tone="subtle">
        {t('Cfg_BansHint')}
      </Txt>
      {page.soundpadBans.length === 0 && <Txt tone="muted">{t('Cfg_BansEmpty')}</Txt>}
      {page.soundpadBans.map((item) => (
        <PersonRow key={item.userId} id={item.userId} note={item.reason ?? undefined}>
          <IconButton
            icon="close"
            label={t('Cfg_BanRemove', person(item.userId).name)}
            onPress={() => remove.mutate(item)}
          />
        </PersonRow>
      ))}
      <Button icon="plus" onPress={() => setAdding(true)}>
        {t('Cfg_BanAdd')}
      </Button>
      <Sheet open={adding} close={() => setAdding(false)} title={t('Cfg_BanAdd')}>
        <Input label={t('Cfg_BanReason')} value={reason} onChangeText={setReason} maxLength={200} />
        {/* Choosing another member takes the place of the first. */}
        <PeoplePicker value={who} onChange={(ids) => setWho(ids.slice(-1))} max={2} />
        <Button kind="primary" busy={add.isPending} disabled={!member} onPress={() => add.mutate(member)}>
          {t('Cfg_BanAdd')}
        </Button>
      </Sheet>
    </Section>
  );
}
