import { type FormEvent, useState } from 'react';
import { toast } from 'sonner';
import { type InventorySteamAccount, removeTradeLink, saveTradeLink } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button, IconButton, LinkButton } from '@/components/ui';
import { Block } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Field, inputClass, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

/** Steam finds items that have every typed word; its names have no exterior in brackets, but the description tells it. */
export const searchWords = (name: string) => name.replace(/[()]/g, '');

interface Buttons {
  accounts: InventorySteamAccount[];
  /** The item it is about: Steam can't be told, so its name is copied for the search there. */
  item?: string;
}

/** Opens Steam's page of a new offer to someone. Items are picked and confirmed there. */
export function TradeButtons({ accounts, item }: Buttons) {
  const t = useText();
  const open = accounts.filter(({ tradeUrl }) => tradeUrl);
  return open.map(({ id, name, tradeUrl }) => (
    <LinkButton
      key={id}
      href={tradeUrl ?? undefined}
      target="_blank"
      rel="noreferrer"
      variant="primary"
      title={t('Inv_TradeHint')}
      onClick={() => {
        if (item)
          navigator.clipboard?.writeText(searchWords(item)).then(
            () => toast(t('Inv_TradeCopied')),
            () => toast.error(t('Inv_TradeNotCopied')),
          );
      }}
      className={cn('max-w-full', item && 'flex-1')}
    >
      <span className="min-w-0 truncate">{open.length > 1 ? t('Inv_TradeWith', name) : t('Inv_Trade')}</span>
      <Icon name="external" />
    </LinkButton>
  ));
}

/** One's own trade links, one for each Steam account. */
export function TradeLinks({ accounts, shares }: { accounts: InventorySteamAccount[]; shares: boolean }) {
  const t = useText();
  const { server } = useServer();
  const [link, setLink] = useState('');
  const path = { guildId: server.id };
  const save = useChange({
    refresh: [['inventory']],
    send: () => saveTradeLink({ path, body: { link }, throwOnError: true }),
    done: 'Inv_TradeSaved',
    after: () => setLink(''),
  });
  const remove = useChange<string>({
    refresh: [['inventory']],
    send: (steamId) => removeTradeLink({ path: { ...path, steamId }, throwOnError: true }),
    done: 'Inv_TradeRemoved',
  });
  const counted = accounts.filter((account) => account.counted);
  if (counted.length === 0) return null;
  const saved = counted.filter(({ tradeUrl }) => tradeUrl);
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (link.trim()) save.mutate();
  };
  return (
    <Block title={t('Inv_TradeLink')}>
      <p className="-mt-1 mb-3 text-small text-text-muted">{t(shares ? 'Inv_TradeLead' : 'Inv_TradeLeadHidden')}</p>
      {saved.length > 0 && (
        <ul className="mb-3 divide-y divide-border border-y border-border">
          {saved.map(({ id, name }) => (
            <li key={id} className="flex items-center gap-3 py-1.5">
              <span className="min-w-0 flex-1 wrap-anywhere">{name}</span>
              <IconButton
                label={t('Inv_TradeRemove', name)}
                disabled={remove.isPending}
                onClick={() => remove.mutate(id)}
              >
                <Icon name="bin" />
              </IconButton>
            </li>
          ))}
        </ul>
      )}
      <form onSubmit={submit} className="space-y-3">
        <Field label={t(saved.length > 0 ? 'Inv_TradeAnother' : 'Inv_TradePaste')}>
          <input
            type="url"
            value={link}
            onChange={(event) => setLink(event.target.value)}
            maxLength={200}
            autoComplete="off"
            placeholder="https://steamcommunity.com/tradeoffer/new/…"
            className={inputClass}
          />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" variant="primary" className="flex-1" busy={save.isPending} disabled={!link.trim()}>
            {t('Plan_Save')}
          </Button>
          <LinkButton
            href="https://steamcommunity.com/my/tradeoffers/privacy"
            target="_blank"
            rel="noreferrer"
            className="flex-1 whitespace-nowrap"
          >
            {t('Inv_TradeFind')}
            <Icon name="external" />
          </LinkButton>
        </div>
      </form>
    </Block>
  );
}
