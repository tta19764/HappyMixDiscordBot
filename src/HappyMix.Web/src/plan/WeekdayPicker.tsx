import type { DayOfWeek } from '@/api/generated';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import { weekdays } from '@/lib/format';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';

/** Seven toggles, Monday first. */
export function WeekdayPicker({
  label,
  value,
  onChange,
  disabled = [],
  className,
}: {
  label?: string;
  value: DayOfWeek[];
  onChange: (days: DayOfWeek[], toggled: DayOfWeek) => void;
  disabled?: readonly DayOfWeek[];
  className?: string;
}) {
  const t = useText();
  const { format } = useServer();
  return (
    <fieldset aria-label={label ?? t('New_Weekdays')} className={cn('grid max-w-105 grid-cols-7 gap-1', className)}>
      {weekdays.map((day) => {
        const on = value.includes(day);
        return (
          <Button
            key={day}
            aria-pressed={on}
            aria-label={format.weekday(day)}
            disabled={disabled.includes(day)}
            onClick={() => onChange(on ? value.filter((item) => item !== day) : [...value, day], day)}
            className="px-0 font-medium text-text-muted aria-pressed:border-brand aria-pressed:bg-brand aria-pressed:text-brand-ink"
          >
            {format.weekday(day, 'short')}
          </Button>
        );
      })}
    </fieldset>
  );
}
