import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { toast } from 'sonner';
import { linkAccounts } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Empty, Field, inputClass, Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { LinkChanges } from './LinkChanges';
import { Note, PageHead } from './parts';

/** Accounts of one person, linked by an administrator. */
export function LinksPage({ primary, alternate }: { primary?: string; alternate?: string }) {
  const t = useText();
  const { queries, format } = useServer();
  const [linking, setLinking] = useState(!!primary && !!alternate);
  return (
    <>
      <PageHead
        title={t('Page_LinkedAccounts')}
        lead={t('Lnk_Lead')}
        aside={
          !linking && (
            <Button variant="primary" onClick={() => setLinking(true)}>
              <Icon name="plus" />
              {t('Lnk_New')}
            </Button>
          )
        }
      />
      {linking && <Link first={{ primary, alternate }} close={() => setLinking(false)} />}
      <Loaded query={useQuery(queries.accountLinks)}>
        {(families) =>
          families.length === 0 ? (
            <Empty title={t('Lnk_None')} body={t('Lnk_NoneBody')} />
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {families.map((family) => (
                <li key={family.primaryId}>
                  <Card className="p-4">
                    <Account id={family.primaryId} hint={t('Lnk_Main')} />
                    <ul className="mt-3 space-y-3 border-l-2 border-border pl-4">
                      {family.alternates.map((link) => (
                        <li key={link.alternateId}>
                          <Account id={link.alternateId} hint={t('Rec_LinkedAt', format.date(link.linkedAt))} />
                        </li>
                      ))}
                    </ul>
                  </Card>
                </li>
              ))}
            </ul>
          )
        }
      </Loaded>
    </>
  );
}

function Account({ id, hint }: { id: string; hint: string }) {
  const { person } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <div className="flex items-center gap-3">
      <Avatar id={id} name={name} url={avatarUrl} />
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-small text-text-subtle">{hint}</span>
      </span>
    </div>
  );
}

/** First the two accounts, then what changes. */
function Link({ first, close }: { first: { primary?: string; alternate?: string }; close: () => void }) {
  const t = useText();
  const { queries, person } = useServer();
  const { data: people } = useQuery(queries.people);
  const [primary, setPrimary] = useState(first.primary ?? '');
  const [alternate, setAlternate] = useState(first.alternate ?? '');
  const [checking, setChecking] = useState(false);
  const everyone = [...(people?.values() ?? [])].sort((one, other) => one.name.localeCompare(other.name));
  const select = (value: string, change: (id: string) => void, without: string) => (
    <select value={value} onChange={(event) => change(event.target.value)} className={inputClass}>
      <option value="">{t('Lnk_Choose')}</option>
      {everyone
        .filter(({ id }) => id !== without)
        .map(({ id, name }) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
    </select>
  );
  return (
    <div className="page-in mb-6">
      <Block title={checking ? t('Lnk_Step2', person(alternate).name, person(primary).name) : t('Lnk_Step1')}>
        {checking ? (
          <Changes primary={primary} alternate={alternate} back={() => setChecking(false)} close={close} />
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              setChecking(true);
            }}
          >
            <div className="grid gap-4 md:grid-cols-2">
              <Field label={t('Lnk_MainAccount')} hint={t('Lnk_MainHint')}>
                {select(primary, setPrimary, alternate)}
              </Field>
              <Field label={t('Lnk_OtherAccount')} hint={t('Lnk_OtherHint')}>
                {select(alternate, setAlternate, primary)}
              </Field>
            </div>
            <div className="flex gap-2">
              <Button type="submit" variant="primary" disabled={!primary || !alternate}>
                {t('Lnk_Check')}
              </Button>
              <Button onClick={close}>{t('Cancel')}</Button>
            </div>
          </form>
        )}
      </Block>
    </div>
  );
}

function Changes({
  primary,
  alternate,
  back,
  close,
}: {
  primary: string;
  alternate: string;
  back: () => void;
  close: () => void;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const query = useQuery(queries.linkPreview(primary, alternate));
  if (query.isError)
    return (
      <div className="space-y-3">
        <Note tone="warn">{query.error.message || t('Error_Block')}</Note>
        <Button onClick={back}>{t('Lnk_Back')}</Button>
      </div>
    );
  return (
    <Loaded query={query}>
      {(preview) => (
        <LinkChanges
          preview={preview}
          send={async (choices) => {
            const { data } = await linkAccounts({
              path: { guildId: server.id },
              body: { primaryId: primary, alternateId: alternate, ...choices },
              throwOnError: true,
            });
            if (data.rolesFailed) toast.warning(t('Lnk_RolesFailed'));
          }}
          after={close}
          back={back}
          backLabel={t('Lnk_Back')}
        />
      )}
    </Loaded>
  );
}
