import type { ReactNode } from 'react';
import { LinkButton } from '@/components/ui';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';

/** All a page has to say when it can't show anything else. */
export function Message({
  code,
  title,
  body,
  action,
}: {
  code?: number;
  title: TextKey;
  body?: TextKey;
  action?: ReactNode;
}) {
  const t = useText();
  return (
    <>
      {code && <p className="font-semibold text-text-subtle">{code}</p>}
      <h1 className="text-display font-semibold">{t(title)}</h1>
      {body && <p className="text-text-muted">{t(body)}</p>}
      {action && <div className="mt-2">{action}</div>}
    </>
  );
}

/** A page of the server that this person may not open. It stays inside the frame, so the menu is at hand. */
export function Refused() {
  const t = useText();
  return (
    <div className="mx-auto grid min-h-[60dvh] max-w-md content-center gap-3">
      <Message
        code={403}
        title="Refused_Title"
        body="Refused_Body"
        action={<LinkButton href="/app">{t('BackHome')}</LinkButton>}
      />
    </div>
  );
}
