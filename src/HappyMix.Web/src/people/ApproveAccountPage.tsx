import { useQuery } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import { toast } from 'sonner';
import { LinkChanges } from '@/admin/LinkChanges';
import { PageHead } from '@/admin/parts';
import { ApiError } from '@/api/client';
import { approveAccountRequest } from '@/api/generated';
import { AppLink } from '@/components/AppLink';
import { Avatar } from '@/components/Avatar';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { Block } from '@/groups/parts';
import { postForm } from '@/lib/postForm';
import { useText } from '@/lib/useText';
import { Loaded } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';

/** Opened from the link another account of the same person made: this account joins that one. */
export function ApproveAccountPage({ requestId, token }: { requestId: string; token: string }) {
  const t = useText();
  const navigate = useNavigate();
  const { server, queries } = useServer();
  const accounts = `/app/servers/${server.id}/me/accounts`;
  const query = useQuery(queries.accountRequest(requestId, token));
  const back = () => void navigate({ to: accounts.slice('/app'.length) as '/' });
  return (
    <div className="mx-auto max-w-3xl">
      <PageHead title={t('Apr_Title')} lead={t('Apr_Lead', server.name)} />
      {query.isError ? (
        query.error instanceof ApiError && query.error.code === 'Link.SameAccount' ? (
          <SwitchAccount />
        ) : (
          <Card className="page-in space-y-3 p-5">
            <h2 className="text-heading font-semibold">{t('Apr_Cant')}</h2>
            <p className="text-text-muted">{query.error.message || t('Error_Block')}</p>
            <AppLink
              href={accounts}
              className="inline-flex min-h-10 items-center rounded-control border border-border-strong px-4 font-medium hover:bg-hover"
            >
              {t('Apr_MyAccounts')}
            </AppLink>
          </Card>
        )
      ) : (
        <Loaded query={query} skeleton="h-80">
          {(preview) => (
            <div className="space-y-4">
              <div className="grid items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
                <Side id={preview.alternateId} hint={t('Apr_ThisAccount')} />
                <Icon name="next" className="mx-auto text-text-subtle max-sm:rotate-90" />
                <Side id={preview.primaryId} hint={t('Lnk_Main')} />
              </div>
              <Block title={t('Apr_Changes')}>
                <LinkChanges
                  preview={preview}
                  send={async (choices) => {
                    const { data } = await approveAccountRequest({
                      path: { guildId: server.id, requestId },
                      body: { token, ...choices },
                      throwOnError: true,
                    });
                    if (data.rolesFailed) toast.warning(t('Lnk_RolesFailed'));
                  }}
                  after={back}
                  back={back}
                  backLabel={t('Cancel')}
                />
              </Block>
            </div>
          )}
        </Loaded>
      )}
    </div>
  );
}

function Side({ id, hint }: { id: string; hint: string }) {
  const { person } = useServer();
  const { name, avatarUrl } = person(id);
  return (
    <Card className="flex min-w-0 items-center gap-3 p-4">
      <Avatar id={id} name={name} url={avatarUrl} />
      <span className="min-w-0">
        <span className="block truncate font-medium">{name}</span>
        <span className="block text-small text-text-subtle">{hint}</span>
      </span>
    </Card>
  );
}

/** The link was opened by the account that made it. After signing in as the other one, this page opens again. */
function SwitchAccount() {
  const t = useText();
  const { session, person } = useServer();
  return (
    <Card className="page-in space-y-4 p-5">
      <h2 className="text-heading font-semibold">{t('Apr_Switch')}</h2>
      <p className="text-text-muted">{t('Apr_SwitchBody', person(session.userId).name)}</p>
      <ol className="space-y-2">
        {(['Apr_Switch1', 'Apr_Switch2', 'Apr_Switch3'] as const).map((step, index) => (
          <li key={step} className="flex gap-3">
            <span
              aria-hidden="true"
              className="grid size-6 shrink-0 place-items-center rounded-full bg-surface-2 text-caption font-semibold"
            >
              {index + 1}
            </span>
            <span>{t(step)}</span>
          </li>
        ))}
      </ol>
      <Button
        variant="primary"
        onClick={() => postForm('/logout', session.csrfToken, { returnUrl: location.pathname + location.search })}
      >
        <Icon name="logout" />
        {t('SignOut')}
      </Button>
    </Card>
  );
}
