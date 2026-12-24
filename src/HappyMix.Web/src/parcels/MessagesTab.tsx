import { Note } from '@/admin/parts';
import { type ParcelList, type ParcelMessages, saveParcelMessages, testParcelMessage } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Button } from '@/components/ui';
import { Block, Toggle } from '@/groups/parts';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

type Choice = [keyof ParcelMessages, TextKey, TextKey?];

const places: Choice[] = [
  ['dm', 'Parcels_MsgDm', 'Parcels_MsgDmHint'],
  ['bell', 'Parcels_MsgBell'],
];
const news: Choice[] = [
  ['found', 'Parcels_MsgFound', 'Parcels_MsgFoundHint'],
  ['moving', 'Parcels_MsgMoving'],
  ['ready', 'Parcels_MsgReady', 'Parcels_MsgReadyHint'],
  ['received', 'Parcels_MsgReceived', 'Parcels_MsgReceivedHint'],
  ['problem', 'Parcels_MsgProblem', 'Parcels_MsgProblemHint'],
];

/** What the bot writes about, and where. */
export function MessagesTab({ list: { messages } }: { list: ParcelList }) {
  const t = useText();
  const { server, queries } = useServer();
  const path = { guildId: server.id };
  const save = useChange<ParcelMessages>({
    refresh: [['parcels']],
    send: (body) => saveParcelMessages({ path, body, throwOnError: true }),
    show: (next, set) => set(queries.parcels, (all) => ({ ...all, messages: next })),
  });
  const test = useChange({
    refresh: [],
    send: () => testParcelMessage({ path, throwOnError: true }),
    done: 'Parcels_MsgTestSent',
  });
  const none = !messages.dm && !messages.bell;
  const toggles = (choices: Choice[], disabled = false) =>
    choices.map(([key, label, hint]) => (
      <Toggle
        key={key}
        label={t(label)}
        hint={hint && t(hint)}
        checked={messages[key]}
        disabled={disabled}
        onChange={(on) => save.mutate({ ...messages, [key]: on })}
      />
    ));
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <Block title={t('Parcels_MsgWhere')}>
        <div className="divide-y divide-border">{toggles(places)}</div>
        <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-border pt-4">
          <p className="min-w-0 flex-1 basis-48 text-small text-text-muted">{t('Parcels_MsgTestHint')}</p>
          <Button busy={test.isPending} onClick={() => test.mutate()}>
            <Icon name="bell" />
            {t('Parcels_MsgTest')}
          </Button>
        </div>
      </Block>
      <Block title={t('Parcels_MsgWhat')}>
        {none && <Note tone="warn">{t('Parcels_MsgNone')}</Note>}
        <div className="divide-y divide-border">{toggles(news, none)}</div>
      </Block>
    </div>
  );
}
