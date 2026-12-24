import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { giveLook, type LookOnSale, type LookPresent, setLookPrice, takeLookBack } from '@/api/generated';
import { kinds, lookText } from '@/looks/kinds';
import type { Values } from '@/settings/values';
import { kindPrices } from '@/settings/words';
import { useChange } from '../changes';
import { Sample } from '../LookSample';
import { PeoplePicker, Select } from '../pickers';
import { useServer, useText } from '../server';
import { Button, Confirm, IconButton, Loaded, PersonRow, Section, Segments, Sheet, Toggle, Txt } from '../ui';
import { NumberField } from './NumberField';

const maxPrice = 100_000;
const maxGoal = 1_000_000;
const parts = [['looks'], ['people']];
type Shown = 'sale' | 'earned';

/** The price of single looks, those not in the shop, and looks given away. */
export function LooksForAdmins({ values }: { values: Values }) {
  const t = useText();
  const { queries } = useServer();
  const [open, setOpen] = useState<Shown>();
  const [giving, setGiving] = useState(false);
  return (
    <Loaded query={useQuery(queries.looksForAdmins)}>
      {({ looks, presents }) => (
        <>
          {(['sale', 'earned'] as const).map((part) => (
            <Section key={part} title={t(part === 'sale' ? 'Looks_Manage' : 'Looks_ManageEarned')}>
              <Txt size="small" tone="subtle">
                {t(part === 'sale' ? 'Looks_ManageHint' : 'Looks_ManageEarnedHint')}
              </Txt>
              <Button icon={open === part ? 'up' : 'chevron'} onPress={() => setOpen(open === part ? undefined : part)}>
                {t(open === part ? 'Close' : 'Grp_OpenIt')}
              </Button>
              {open === part &&
                looks
                  .filter(({ feat }) => (part === 'earned') === !!feat)
                  .map((look) => (
                    <OnSale
                      key={look.id}
                      look={look}
                      usual={
                        look.feat
                          ? String(look.usualGoal)
                          : (values[`coins.${look.moving ? 'lookMoving' : kindPrices[look.kind]}`] ?? '')
                      }
                    />
                  ))}
            </Section>
          ))}
          <Section title={t('Looks_Presents')}>
            <Txt size="small" tone="subtle">
              {t('Looks_PresentsHint')}
            </Txt>
            <Presents presents={presents} />
            <Button icon="plus" onPress={() => setGiving(true)}>
              {t('Looks_Give')}
            </Button>
          </Section>
          {giving && <Give looks={looks} close={() => setGiving(false)} />}
        </>
      )}
    </Loaded>
  );
}

/** A look in the shop with its price, or one that is earned with its goal. */
function OnSale({ look, usual }: { look: LookOnSale; usual: string }) {
  const t = useText();
  const { server } = useServer();
  const name = t(lookText(look.id));
  const earned = look.feat !== null;
  const now = earned ? look.goal : look.price;
  const send = (value: number | null, hidden: boolean) =>
    setLookPrice({
      path: { guildId: server.id, lookId: look.id },
      body: { price: earned ? null : value, goal: earned ? value : null, hidden },
      throwOnError: true,
    });
  const change = useChange<{ value: number | null; hidden: boolean }>({
    parts,
    send: ({ value, hidden }) => send(value, hidden),
    done: () => t('Looks_Saved', name),
    undo: () => () => send(now, look.hidden),
  });
  return (
    <View style={{ gap: 6 }}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
        <View style={{ width: 110, opacity: look.hidden ? 0.45 : 1 }}>
          <Sample look={look} />
        </View>
        <View style={{ flex: 1 }}>
          <Txt bold>{name}</Txt>
          {look.feat && (
            <Txt size="caption" tone="subtle">
              {t(`Feat_${look.feat}`)}
            </Txt>
          )}
        </View>
        <NumberField
          label={t(earned ? 'Looks_GoalOf' : 'Looks_PriceOf', name)}
          value={now}
          placeholder={usual}
          isAllowed={(text) =>
            /^\d+$/.test(text) && (earned ? Number(text) > 0 && Number(text) <= maxGoal : Number(text) <= maxPrice)
          }
          onSave={(value) => change.mutate({ value, hidden: look.hidden })}
        />
      </View>
      <Toggle
        label={t(earned ? 'Looks_CanEarn' : 'Looks_InShopShort')}
        value={!look.hidden}
        onChange={(on) => change.mutate({ value: now, hidden: !on })}
      />
    </View>
  );
}

function Presents({ presents }: { presents: LookPresent[] }) {
  const t = useText();
  const { server, person, format } = useServer();
  const [asked, setAsked] = useState<LookPresent>();
  const take = useChange<LookPresent>({
    parts,
    send: ({ id }) => takeLookBack({ path: { guildId: server.id, rentalId: id }, throwOnError: true }),
    done: () => t('Looks_TakenBack'),
    after: () => setAsked(undefined),
  });
  if (presents.length === 0) return <Txt tone="muted">{t('Looks_NoPresents')}</Txt>;
  return (
    <>
      {presents.map((present) => (
        <PersonRow
          key={present.id}
          id={present.userId}
          note={[
            t(lookText(present.lookId)),
            present.until ? t('Looks_Until', format.dayMonth(present.until)) : t('Looks_Days_ever'),
            t('Coin_By', person(present.by).name),
          ].join(' · ')}
        >
          <IconButton icon="close" label={t('Looks_TakeBack')} onPress={() => setAsked(present)} />
        </PersonRow>
      ))}
      {asked && (
        <Confirm
          open
          close={() => setAsked(undefined)}
          title={t('Looks_TakeBackAsk', t(lookText(asked.lookId)))}
          body={t('Looks_TakeBackBody', person(asked.userId).name)}
          action={t('Looks_TakeBack')}
          busy={take.isPending}
          onConfirm={() => take.mutate(asked)}
        />
      )}
    </>
  );
}

const lengths = { week: 7, month: 30, ever: null } as const;

function Give({ looks, close }: { looks: LookOnSale[]; close: () => void }) {
  const t = useText();
  const { server, person } = useServer();
  const [who, setWho] = useState<string[]>([]);
  const [lookId, setLookId] = useState(looks[0]?.id ?? '');
  const [length, setLength] = useState<keyof typeof lengths>('month');
  const [userId = ''] = who;
  const look = looks.find(({ id }) => id === lookId);
  const give = useChange<string>({
    parts,
    send: (to) =>
      giveLook({
        path: { guildId: server.id },
        body: { userId: to, lookId, days: lengths[length] },
        throwOnError: true,
      }),
    done: (to) => t('Looks_Given', person(to).name),
    after: close,
  });
  return (
    <Sheet open close={close} title={t('Looks_Give')}>
      <Txt size="small" bold>
        {t('Looks_GiveLook')}
      </Txt>
      <View style={{ flexDirection: 'row' }}>
        <Select
          label={t('Looks_GiveLook')}
          value={lookId}
          onChange={setLookId}
          options={kinds.flatMap((kind) =>
            looks
              .filter((item) => item.kind === kind)
              .map((item) => ({ value: item.id, label: t(lookText(item.id)), hint: t(`Looks_Kind_${kind}`) })),
          )}
        />
      </View>
      {look && <Sample look={look} />}
      <Txt size="small" bold>
        {t('Looks_GiveFor')}
      </Txt>
      <Segments
        value={length}
        onChange={setLength}
        options={(['week', 'month', 'ever'] as const).map((value) => ({ value, label: t(`Looks_Days_${value}`) }))}
      />
      <Txt size="small" bold>
        {t('Coin_PenaltyMember')}
      </Txt>
      {/* Choosing another member takes the place of the first. */}
      <PeoplePicker value={who} onChange={(ids) => setWho(ids.slice(-1))} max={2} />
      <Button kind="primary" busy={give.isPending} disabled={!userId} onPress={() => give.mutate(userId)}>
        {userId ? t('Looks_GiveTo', person(userId).name) : t('Coin_PenaltyPick')}
      </Button>
    </Sheet>
  );
}
