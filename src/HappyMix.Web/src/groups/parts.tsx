import { Menu } from '@base-ui/react/menu';
import type { ReactElement, ReactNode } from 'react';
import { toast } from 'sonner';
import { Icon } from '@/components/Icon';
import type { IconName } from '@/components/icons';
import { menuItem, menuPopup } from '@/components/menu';
import { Sheet } from '@/components/Sheet';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { useChange } from '@/plan/parts';

type Change<Input> = Parameters<typeof useChange<Input>>[0];

/** A change of a group. Discord may refuse the role that comes with it; the change itself is saved then. */
export function useGroupChange<Input = void>({ send, ...options }: Change<Input>) {
  const t = useText();
  return useChange<Input>({
    refresh: [['groups'], ['home'], ['navigation']],
    ...options,
    send: async (input) => {
      const result = (await send(input)) as { data?: { roleSyncFailed?: boolean } } | undefined;
      if (result?.data?.roleSyncFailed) toast.warning(t('Grp_RoleFailed'));
    },
  });
}

export function Block({
  title,
  aside,
  className,
  children,
}: {
  title: string;
  aside?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <Card className={cn('p-4 md:p-5', className)}>
      <div className="mb-3 flex min-h-8 items-center gap-3">
        <h2 className="min-w-0 flex-1 text-heading font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </Card>
  );
}

export interface Action {
  label: string;
  icon: IconName;
  onSelect: () => void;
  danger?: boolean;
}

/** The less common actions of a row or a page. */
export function ActionMenu({ trigger, actions }: { trigger: ReactElement; actions: Action[] }) {
  return (
    <Menu.Root>
      <Menu.Trigger render={trigger} />
      <Menu.Portal>
        <Menu.Positioner sideOffset={6} align="end" className="z-50">
          <Menu.Popup className={menuPopup}>
            {actions.map((action) => (
              <Menu.Item
                key={action.label}
                onClick={action.onSelect}
                className={cn(menuItem, action.danger && 'text-danger')}
              >
                <Icon name={action.icon} />
                {action.label}
              </Menu.Item>
            ))}
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}

/** Asks before something that can't be taken back. */
export function Confirm({
  open,
  close,
  title,
  action,
  busy,
  ready = true,
  onConfirm,
  children,
}: {
  open: boolean;
  close: () => void;
  title: string;
  action: string;
  busy?: boolean;
  ready?: boolean;
  onConfirm: () => void;
  children: ReactNode;
}) {
  const t = useText();
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={title}
      footer={
        <div className="flex gap-2">
          <Button
            busy={busy}
            disabled={!ready}
            onClick={onConfirm}
            className="flex-1 border-danger-line bg-danger-tint text-danger hover:border-danger"
          >
            {action}
          </Button>
          <Button onClick={close}>{t('Cancel')}</Button>
        </div>
      }
    >
      <div className="space-y-4 text-text-muted">{children}</div>
    </Sheet>
  );
}

export function Toggle({
  label,
  hint,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  hint?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <label className={cn('flex min-h-11 items-center gap-4 py-2', disabled ? 'opacity-45' : 'cursor-pointer')}>
      <span className="min-w-0 flex-1">
        <span className="block font-medium">{label}</span>
        {hint && <span className="block text-small text-text-subtle">{hint}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        aria-checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="relative h-6 w-10.5 shrink-0 appearance-none rounded-full border border-border-strong bg-surface-2 transition-colors duration-120 before:absolute before:top-0.75 before:left-0.75 before:size-4 before:rounded-full before:bg-text-muted before:transition-transform before:duration-120 checked:border-transparent checked:bg-mint-fill checked:before:translate-x-4.5 checked:before:bg-mint-ink"
      />
    </label>
  );
}
