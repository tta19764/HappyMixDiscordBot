import { Dialog } from '@base-ui/react/dialog';
import type { ReactNode } from 'react';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Icon } from './Icon';
import { IconButton } from './ui';

interface SheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  /** From the right on a wide screen, always from the bottom on a phone. */
  side?: 'right' | 'bottom';
  /** Room for two columns. */
  wide?: boolean;
  /** Another one starts at the top again. */
  step?: number;
  footer?: ReactNode;
  children: ReactNode;
}

/** A panel for quick edits that keeps the page in place behind it. */
export function Sheet({
  open,
  onOpenChange,
  title,
  description,
  side = 'right',
  wide,
  step,
  footer,
  children,
}: SheetProps) {
  const t = useText();
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Backdrop className="fixed inset-0 z-40 bg-black/50 transition-opacity duration-180 data-ending-style:opacity-0 data-starting-style:opacity-0" />
        <Dialog.Popup
          className={cn(
            'fixed inset-x-0 bottom-0 z-50 flex max-h-[85dvh] flex-col rounded-t-card border-t border-border-strong bg-surface pb-[env(safe-area-inset-bottom)] shadow-float outline-none',
            'motion-safe:transition-transform motion-safe:duration-180 data-ending-style:translate-y-full data-starting-style:translate-y-full',
            side === 'right' &&
              'md:inset-y-0 md:right-0 md:left-auto md:max-h-none md:w-105 md:rounded-none md:border-t-0 md:border-l md:data-ending-style:translate-x-full md:data-ending-style:translate-y-0 md:data-starting-style:translate-x-full md:data-starting-style:translate-y-0',
            side === 'right' && wide && 'md:w-[min(56rem,100vw-3rem)]',
          )}
        >
          <header className="flex items-start gap-4 px-5 pt-5 pb-3">
            <div className="min-w-0 flex-1">
              <Dialog.Title className="text-heading font-semibold">{title}</Dialog.Title>
              {description && (
                <Dialog.Description className="mt-1 text-small text-text-muted">{description}</Dialog.Description>
              )}
            </div>
            <Dialog.Close
              render={
                <IconButton label={t('Close')} className="-mt-1 -mr-1 border-transparent">
                  <Icon name="close" />
                </IconButton>
              }
            />
          </header>
          <div key={step} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-5">
            {children}
          </div>
          {footer && <footer className="border-t border-border px-5 py-4">{footer}</footer>}
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
