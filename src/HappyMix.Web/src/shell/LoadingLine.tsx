import { useIsFetching, useIsMutating } from '@tanstack/react-query';
import { useText } from '@/lib/useText';

/** A line along the top while something new loads or is being saved; quiet updates of what is already shown don't count. */
export function LoadingLine() {
  const t = useText();
  const loading = useIsFetching({ predicate: ({ state }) => state.data === undefined });
  const saving = useIsMutating();
  if (loading + saving === 0) return null;
  return <div role="progressbar" aria-label={t('Loading')} className="loading-line late" />;
}
