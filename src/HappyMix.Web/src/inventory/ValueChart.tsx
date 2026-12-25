import { useState } from 'react';
import type { InventoryCurrency, ValueDay } from '@/api/generated';
import { DayLine } from '@/components/DayLine';
import { Block } from '@/groups/parts';
import { useText } from '@/lib/useText';
import { Segments } from '@/plan/parts';
import { useMoney } from './parts';

const views = ['total', 'cs2', 'dota2'] as const;

/** The value day by day. The scale starts near the lowest value, so the line shows changes, not sizes. */
export function ValueChart({ days, currency }: { days: ValueDay[]; currency: InventoryCurrency }) {
  const t = useText();
  const money = useMoney(currency);
  const [view, setView] = useState<(typeof views)[number]>('total');
  if (days.length < 2)
    return (
      <Block title={t('Inv_History')}>
        <p className="text-text-muted">{t('Inv_HistoryEmpty')}</p>
      </Block>
    );
  return (
    <Block
      title={t('Inv_History')}
      aside={
        <Segments
          label={t('Inv_HistoryOf')}
          value={view}
          onChange={setView}
          options={[
            { value: 'total', label: t('Inv_All') },
            { value: 'cs2', label: 'CS2' },
            { value: 'dota2', label: 'Dota 2' },
          ]}
        />
      }
    >
      <DayLine
        key={view}
        days={days.map((item) => ({ day: item.day, value: item[view] }))}
        label={t('Inv_History')}
        text={money.sum}
        note={(index) => {
          const day = days[index];
          return view === 'total' && day && ` (CS2 ${money.sum(day.cs2)}, Dota 2 ${money.sum(day.dota2)})`;
        }}
      />
    </Block>
  );
}
