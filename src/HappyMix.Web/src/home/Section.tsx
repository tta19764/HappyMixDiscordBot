import type { ReactNode } from 'react';
import { AppLink } from '@/components/AppLink';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';

/** A block of Home: its name, something on the right and the content. */
export function Section({ title, aside, children }: { title: TextKey; aside?: ReactNode; children: ReactNode }) {
  const t = useText();
  return (
    <section aria-label={t(title)} className="min-w-0">
      <header className="mb-3 flex min-h-6 items-baseline gap-3">
        <h2 className="flex-1 text-heading font-semibold">{t(title)}</h2>
        {aside}
      </header>
      {children}
    </section>
  );
}

export const HeaderLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <AppLink href={href} className="text-small font-medium text-text-muted hover:text-text hover:underline">
    {children}
  </AppLink>
);
