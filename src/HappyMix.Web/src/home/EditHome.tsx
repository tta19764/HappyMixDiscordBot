import { Switch } from '@base-ui/react/switch';
import {
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';
import type { HomeLayout } from '@/api/generated';
import { saveDefaultHomeLayout, saveHomeLayout } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useText } from '@/lib/useText';
import { useServer } from '@/shell/ServerContext';
import { blocks } from './registry';
import { availableItems, yoursItems } from './words';
import { ItemIcon } from './YoursStrip';

/** Hides and reorders the blocks of Home, hides single tiles of "About you", and lets the sliders move or not. */
export default function EditHome({
  open,
  onOpenChange,
  layout,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  layout: HomeLayout;
}) {
  const t = useText();
  const { server, queries } = useServer();
  const cache = useQueryClient();
  const { data: yours } = useQuery(queries.yours);
  const [order, setOrder] = useState(layout.order);
  const [hidden, setHidden] = useState(layout.hidden);
  const [slidersMove, setSlidersMove] = useState(layout.slidersMove);
  // Opening starts from what is saved.
  useEffect(() => {
    if (!open) return;
    setOrder(layout.order);
    setHidden(layout.hidden);
    setSlidersMove(layout.slidersMove);
  }, [open, layout]);

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const save = useMutation({
    mutationFn: async ({ forServer, reset }: { forServer?: boolean; reset?: boolean }) => {
      const options = {
        path: { guildId: server.id },
        body: reset ? { order: null, hidden: null } : { order, hidden, slidersMove },
        throwOnError: true,
      } as const;
      if (!forServer) return (await saveHomeLayout(options)).data;
      await saveDefaultHomeLayout(options);
      // The administrator keeps seeing what they have just made the default.
      return (await saveHomeLayout({ ...options, body: { order: null, hidden: null } })).data;
    },
    onSuccess: (saved, { forServer }) => {
      cache.setQueryData(queries.layout.queryKey, saved);
      toast.success(t(forServer ? 'EditHome_SavedForServer' : 'EditHome_Saved'));
      onOpenChange(false);
    },
    onError: (error) => toast.error(error.message || t('Error_Save')),
  });

  const known = order.filter((key) => blocks[key]);
  const toggle = (key: string) =>
    setHidden(hidden.includes(key) ? hidden.filter((item) => item !== key) : [...hidden, key]);
  const move = (from: number, to: number) => setOrder(arrayMove(known, from, to));
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) move(known.indexOf(String(active.id)), known.indexOf(String(over.id)));
  };
  // Only tiles the person has; an administrator sets the default for everyone's.
  const items = server.administrator ? yoursItems : yours ? availableItems(yours) : [];

  return (
    <Sheet
      open={open}
      onOpenChange={onOpenChange}
      title={t('EditHome')}
      description={t('EditHome_Lead')}
      footer={
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" busy={save.isPending} onClick={() => save.mutate({})} className="flex-1">
              {t('EditHome_Save')}
            </Button>
            {layout.source === 'member' ? (
              <Button busy={save.isPending} onClick={() => save.mutate({ reset: true })} className="flex-1">
                {t('EditHome_Reset')}
              </Button>
            ) : (
              <Button onClick={() => onOpenChange(false)} className="flex-1">
                {t('Cancel')}
              </Button>
            )}
          </div>
          {server.administrator && (
            <div>
              <Button
                variant="quiet"
                busy={save.isPending}
                onClick={() => save.mutate({ forServer: true })}
                className="-ml-4"
              >
                {t('EditHome_ForServer')}
              </Button>
              <p className="text-caption text-text-subtle">{t('EditHome_ForServerHelp')}</p>
            </div>
          )}
        </div>
      }
    >
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={known} strategy={verticalListSortingStrategy}>
          <ul className="space-y-2">
            {known.map((key, index) => (
              <BlockRow
                key={key}
                id={key}
                name={t(`Block_${key}` as TextKey)}
                shown={!hidden.includes(key)}
                onToggle={() => toggle(key)}
                onUp={index > 0 ? () => move(index, index - 1) : undefined}
                onDown={index < known.length - 1 ? () => move(index, index + 1) : undefined}
              >
                {key === 'yours' && !hidden.includes(key) && items.length > 0 && (
                  <ul className="border-t border-border py-1 pl-11">
                    {items.map((item) => {
                      const name = t(`Item_${item}` as TextKey);
                      return (
                        <li
                          key={item}
                          className="icon-host flex min-h-10 items-center gap-2.5 pr-3 text-small max-md:min-h-11"
                        >
                          <ItemIcon item={item} className="text-text-subtle" />
                          <span className="flex-1">{name}</span>
                          <Toggle
                            label={t('EditHome_Show', name)}
                            on={!hidden.includes(`yours:${item}`)}
                            onChange={() => toggle(`yours:${item}`)}
                          />
                        </li>
                      );
                    })}
                  </ul>
                )}
              </BlockRow>
            ))}
          </ul>
        </SortableContext>
      </DndContext>
      <div className="mt-5 flex items-center gap-4 border-t border-border pt-4 pr-3">
        <div className="min-w-0 flex-1">
          <p className="font-medium">{t('EditHome_Sliders')}</p>
          <p className="text-caption text-text-subtle">{t('EditHome_SlidersHelp')}</p>
        </div>
        <Toggle label={t('EditHome_Sliders')} on={slidersMove} onChange={() => setSlidersMove(!slidersMove)} />
      </div>
    </Sheet>
  );
}

interface BlockRowProps {
  id: string;
  name: string;
  shown: boolean;
  onToggle: () => void;
  onUp: (() => void) | undefined;
  onDown: (() => void) | undefined;
  children?: React.ReactNode;
}

function BlockRow({ id, name, shown, onToggle, onUp, onDown, children }: BlockRowProps) {
  const t = useText();
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id,
  });
  const small =
    'grid size-8 place-items-center rounded-control text-text-subtle hover:bg-hover hover:text-text disabled:pointer-events-none disabled:opacity-25';
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'rounded-card border border-border bg-bg',
        isDragging && 'relative z-10 border-border-hover shadow-float',
      )}
    >
      <div className="flex min-h-12 items-center gap-1 pr-3 pl-1.5">
        <button
          type="button"
          ref={setActivatorNodeRef}
          {...attributes}
          {...listeners}
          aria-label={t('EditHome_Drag', name)}
          className={cn(small, 'cursor-grab touch-none active:cursor-grabbing')}
        >
          <Icon name="grip" />
        </button>
        <span className={cn('min-w-0 flex-1 truncate font-medium', !shown && 'text-text-subtle')}>{name}</span>
        <button type="button" aria-label={t('EditHome_Up', name)} disabled={!onUp} onClick={onUp} className={small}>
          <Icon name="up" className="size-4.5" />
        </button>
        <button
          type="button"
          aria-label={t('EditHome_Down', name)}
          disabled={!onDown}
          onClick={onDown}
          className={small}
        >
          <Icon name="chevron" className="size-4.5" />
        </button>
        <span className="ml-2 flex">
          <Toggle label={t('EditHome_Show', name)} on={shown} onChange={onToggle} />
        </span>
      </div>
      {children}
    </li>
  );
}

const Toggle = ({ label, on, onChange }: { label: string; on: boolean; onChange: () => void }) => (
  <Switch.Root
    checked={on}
    onCheckedChange={onChange}
    aria-label={label}
    className="relative inline-flex h-5.5 w-9.5 shrink-0 cursor-pointer items-center rounded-full bg-border-strong transition-colors duration-120 after:absolute after:-inset-2.5 data-checked:bg-mint-fill"
  >
    <Switch.Thumb className="size-4 translate-x-0.75 rounded-full bg-bg transition-transform duration-120 data-checked:translate-x-4.75" />
  </Switch.Root>
);
