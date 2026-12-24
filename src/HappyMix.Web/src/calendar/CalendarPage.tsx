import { PageHead, Tabs } from '@/admin/parts';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { CelebrationsTab } from './CelebrationsTab';
import { MonthTab } from './MonthTab';
import { VacationsTab } from './VacationsTab';

const tabs: [string | undefined, TextKey][] = [
  [undefined, 'Calendar_Month'],
  ['celebrations', 'Calendar_Celebrations'],
  ['vacations', 'Calendar_Vacations'],
];

/** Celebrations, birthdays and vacations of the server. */
export function CalendarPage({ tab }: { tab?: string }) {
  const t = useText();
  const [open] = tabs.find(([key]) => key === tab) ?? [undefined];
  return (
    <>
      <PageHead title={t('Calendar_Title')} lead={t('Calendar_Lead')} />
      <Tabs
        label={t('Calendar_Title')}
        page="calendar"
        open={open}
        items={tabs.map(([key, label]) => ({ key, label: t(label) }))}
      />
      {open === 'celebrations' ? <CelebrationsTab /> : open === 'vacations' ? <VacationsTab /> : <MonthTab />}
    </>
  );
}
