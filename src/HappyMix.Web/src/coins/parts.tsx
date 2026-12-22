import type { AppealState } from '@/api/generated';
import { Badge } from '@/components/ui';
import { useText } from '@/lib/useText';

/** How the appeal of a penalty stands. */
export function AppealBadge({ state }: { state: AppealState | null }) {
  const t = useText();
  if (state === null || state === 'possible') return null;
  return (
    <Badge tone={state === 'overturned' ? 'good' : state === 'open' ? 'info' : undefined}>
      {t(`Coin_Appeal_${state}`)}
    </Badge>
  );
}
