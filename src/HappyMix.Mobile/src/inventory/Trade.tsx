import { setStringAsync } from 'expo-clipboard';
import { useState } from 'react';
import { View } from 'react-native';
import { type InventorySteamAccount, removeTradeLink, saveTradeLink } from '@/api/generated';
import { useChange } from '../changes';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { Button, IconButton, Input, Section, Txt, useToast } from '../ui';

/** Opens Steam's page of a new offer. Steam can't be told which item, so its name is copied for the search there. */
export function TradeButtons({ accounts, item }: { accounts: InventorySteamAccount[]; item?: string }) {
  const t = useText();
  const toast = useToast();
  const open = accounts.filter(({ tradeUrl }) => tradeUrl);
  return open.map(({ id, name, tradeUrl }) => (
    <Button
      key={id}
      kind="primary"
      icon="external"
      onPress={async () => {
        if (item) {
          // Steam's names have no exterior in brackets.
          const copied = await setStringAsync(item.replace(/[()]/g, '')).catch(() => false);
          toast({ text: t(copied ? 'Inv_TradeCopied' : 'Inv_TradeNotCopied'), bad: !copied });
        }
        if (tradeUrl) visit(tradeUrl);
      }}
    >
      {open.length > 1 ? t('Inv_TradeWith', name) : t('Inv_Trade')}
    </Button>
  ));
}

/** One's own trade links, one for each Steam account. */
export function TradeLinks({ accounts, shares }: { accounts: InventorySteamAccount[]; shares: boolean }) {
  const t = useText();
  const { server } = useServer();
  const [link, setLink] = useState('');
  const path = { guildId: server.id };
  const save = useChange({
    parts: [['inventory']],
    send: () => saveTradeLink({ path, body: { link: link.trim() }, throwOnError: true }),
    done: () => t('Inv_TradeSaved'),
    after: () => setLink(''),
  });
  const remove = useChange<string>({
    parts: [['inventory']],
    send: (steamId) => removeTradeLink({ path: { ...path, steamId }, throwOnError: true }),
    done: () => t('Inv_TradeRemoved'),
  });
  const counted = accounts.filter((account) => account.counted);
  if (counted.length === 0) return null;
  const saved = counted.filter(({ tradeUrl }) => tradeUrl);
  return (
    <Section title={t('Inv_TradeLink')}>
      <Txt size="small" tone="muted">
        {t(shares ? 'Inv_TradeLead' : 'Inv_TradeLeadHidden')}
      </Txt>
      {saved.map(({ id, name }) => (
        <View key={id} style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Txt style={{ flex: 1 }}>{name}</Txt>
          <IconButton icon="bin" label={t('Inv_TradeRemove', name)} onPress={() => remove.mutate(id)} />
        </View>
      ))}
      <Input
        label={t(saved.length > 0 ? 'Inv_TradeAnother' : 'Inv_TradePaste')}
        value={link}
        onChangeText={setLink}
        maxLength={200}
        inputMode="url"
        autoCapitalize="none"
        placeholder="https://steamcommunity.com/tradeoffer/new/…"
      />
      <Button kind="primary" busy={save.isPending} disabled={!link.trim()} onPress={() => save.mutate()}>
        {t('Plan_Save')}
      </Button>
      <Button icon="external" onPress={() => visit('https://steamcommunity.com/my/tradeoffers/privacy')}>
        {t('Inv_TradeFind')}
      </Button>
    </Section>
  );
}
