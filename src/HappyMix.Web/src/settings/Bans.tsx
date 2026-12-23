import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { allowSoundpad, banFromSoundpad, type SettingsPage } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

/** Members who may not use the soundpad. */
export function Bans({ page }: { page: SettingsPage }) {
  const t = useText();
  const { server, queries, person } = useServer();
  const { data: people } = useQuery(queries.people);
  const [member, setMember] = useState('');
  const [reason, setReason] = useState('');
  const path = (userId: string) => ({ guildId: server.id, userId });
  const ban = (userId: string, why?: string | null) =>
    banFromSoundpad({ path: path(userId), body: { reason: why || null }, throwOnError: true });
  const allow = (userId: string) => allowSoundpad({ path: path(userId), throwOnError: true });
  const add = useChange({
    send: () => ban(member, reason.trim()),
    done: () => t('Cfg_BanDone', person(member).name),
    undo: () => () => allow(member),
    after: () => {
      setMember('');
      setReason('');
    },
    refresh: [['settings']],
  });
  const remove = useChange<SettingsPage['soundpadBans'][number]>({
    send: ({ userId }) => allow(userId),
    done: ({ userId }) => t('Cfg_BanLifted', person(userId).name),
    undo: (old) => () => ban(old.userId, old.reason),
    refresh: [['settings']],
  });
  const others = [...(people?.values() ?? [])]
    .filter(({ id }) => !page.soundpadBans.some((item) => item.userId === id))
    .sort((one, other) => one.name.localeCompare(other.name));
  return (
    <section className="border-border border-t pt-4 pb-2">
      <h3 className="font-medium">{t('Cfg_Bans')}</h3>
      <p className="text-small text-text-subtle">{t('Cfg_BansHint')}</p>
      {page.soundpadBans.length === 0 ? (
        <p className="py-3 text-text-muted">{t('Cfg_BansEmpty')}</p>
      ) : (
        <ul className="my-2">
          {page.soundpadBans.map((item) => (
            <li key={item.userId} className="flex items-center gap-3 py-1.5">
              <Avatar id={item.userId} name={person(item.userId).name} url={person(item.userId).avatarUrl} />
              <span className="min-w-0 flex-1 wrap-anywhere">
                <span className="block font-medium">{person(item.userId).name}</span>
                {item.reason && <span className="block text-small text-text-subtle">{item.reason}</span>}
              </span>
              <IconButton label={t('Cfg_BanRemove', person(item.userId).name)} onClick={() => remove.mutate(item)}>
                <Icon name="close" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate();
        }}
      >
        <select
          aria-label={t('Cfg_BanMember')}
          value={member}
          onChange={(event) => setMember(event.target.value)}
          className={cn(inputClass, 'w-auto min-w-40 flex-1')}
        >
          <option value="">{t('Cfg_BanChoose')}</option>
          {others.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <input
          maxLength={200}
          aria-label={t('Cfg_BanReason')}
          placeholder={t('Cfg_BanReason')}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          className={cn(inputClass, 'w-auto min-w-40 flex-1')}
        />
        <Button type="submit" busy={add.isPending} disabled={!member}>
          {t('Cfg_BanAdd')}
        </Button>
      </form>
    </section>
  );
}
