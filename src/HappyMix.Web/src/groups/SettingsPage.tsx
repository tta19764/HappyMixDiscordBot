import { useBlocker, useNavigate } from '@tanstack/react-router';
import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  closeGroup,
  type GroupPage as Group,
  type GroupAbout,
  removeGroupImage,
  saveGroupAbout,
} from '@/api/generated';
import { client } from '@/api/generated/client.gen';
import { Icon } from '@/components/Icon';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Field, inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { frame, move, type Placement, place } from './crop';
import { tagName } from './GroupsPage';
import { Block, Confirm, Toggle, useGroupChange } from './parts';
import { groupImage } from './tile';

const maxTags = 8;
const builtIn = ['games', 'series', 'films', 'anime'];
const sections: [string, TextKey][] = [
  ['about', 'Set_About'],
  ['picture', 'Set_Picture'],
  ['joining', 'Set_Joining'],
  ['close', 'Set_Close'],
];

type Picture = { bitmap: ImageBitmap; at: Placement } | 'removed';

export function SettingsPage({ group }: { group: Group }) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id, groupId: group.id };
  const [edit, setEdit] = useState<Partial<GroupAbout>>({});
  const [picture, setPicture] = useState<Picture>();
  const saved: GroupAbout = { description: group.description ?? '', tags: group.tags, open: group.open };
  const about = { ...saved, ...edit };
  const changed = JSON.stringify(about) !== JSON.stringify(saved);
  const dirty = changed || picture !== undefined;
  const discard = () => {
    setEdit({});
    setPicture(undefined);
  };
  const save = useGroupChange({
    send: async () => {
      if (changed) await saveGroupAbout({ path, body: about, throwOnError: true });
      if (picture === 'removed') await removeGroupImage({ path, throwOnError: true });
      else if (picture) await upload(path, picture);
    },
    done: 'Plan_Saved',
    after: discard,
  });
  const leaving = useBlocker({
    shouldBlockFn: () => dirty,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  return (
    <div className="grid items-start gap-6 lg:grid-cols-[12rem_minmax(0,1fr)]">
      <nav aria-label={t('Settings')} className="sticky top-6 max-lg:hidden">
        {sections.map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => document.getElementById(`set-${id}`)?.scrollIntoView({ behavior: 'smooth' })}
            className="flex min-h-9 w-full items-center rounded-control px-3 text-left font-medium text-text-muted hover:bg-hover hover:text-text"
          >
            {t(label)}
          </button>
        ))}
      </nav>
      <div className="min-w-0 space-y-4">
        <Section id="about">
          <div className="space-y-5">
            <Field label={t('Grp_Name')} hint={t('Set_NameHint')}>
              <input value={group.name} disabled className={cn(inputClass, 'opacity-60')} />
            </Field>
            <Field label={t('Grp_About')} hint={t('Set_AboutHint', 200 - (about.description ?? '').length)}>
              <textarea
                value={about.description ?? ''}
                onChange={(event) => setEdit({ ...edit, description: event.target.value })}
                maxLength={200}
                rows={3}
                className={cn(inputClass, 'py-2')}
              />
            </Field>
            <TagPicker tags={about.tags} onChange={(tags) => setEdit({ ...edit, tags })} />
          </div>
        </Section>
        <Section id="picture">
          <PictureEditor group={group} picture={picture} onChange={setPicture} />
        </Section>
        <Section id="joining">
          <Toggle
            label={t('Grp_CanAsk')}
            hint={t('Grp_CanAskHint')}
            checked={about.open}
            onChange={(open) => setEdit({ ...edit, open })}
          />
        </Section>
        <Section id="close">
          <CloseGroup group={group} />
        </Section>
        {dirty && (
          <Card className="page-in sticky bottom-4 z-10 flex flex-wrap items-center gap-3 border-border-strong p-3 pl-4 shadow-lg max-md:bottom-22">
            <p role="status" className="flex-1 font-medium">
              {t('Set_Unsaved')}
            </p>
            <Button onClick={discard} disabled={save.isPending}>
              {t('Set_Discard')}
            </Button>
            <Button variant="primary" onClick={() => save.mutate()} disabled={save.isPending}>
              {t('Plan_Save')}
            </Button>
          </Card>
        )}
      </div>
      <Confirm
        open={leaving.status === 'blocked'}
        close={() => leaving.reset?.()}
        title={t('Set_LeaveTitle')}
        action={t('Set_LeaveAction')}
        onConfirm={() => leaving.proceed?.()}
      >
        <p>{t('Set_LeaveBody')}</p>
      </Confirm>
    </div>
  );
}

function Section({ id, children }: { id: string; children: ReactNode }) {
  const t = useText();
  const label = sections.find(([key]) => key === id)?.[1] ?? 'Settings';
  return (
    <section id={`set-${id}`} className="scroll-mt-6 max-md:scroll-mt-20">
      <Block title={t(label)}>{children}</Block>
    </section>
  );
}

function TagPicker({ tags, onChange }: { tags: string[]; onChange: (tags: string[]) => void }) {
  const t = useText();
  const [text, setText] = useState('');
  const full = tags.length >= maxTags;
  const add = (tag: string) => {
    const clean = tag.trim().replace(/^#/, '').replace(/\s+/g, ' ').toLowerCase();
    if (clean && !tags.includes(clean) && !full) onChange([...tags, clean]);
    setText('');
  };
  const chip =
    'inline-flex min-h-8 items-center gap-1.5 rounded-control border px-2.5 text-small transition-colors duration-120 max-md:min-h-10';
  return (
    <fieldset>
      <legend className="mb-1.5 text-small font-medium">{t('Set_Tags')}</legend>
      <div className="flex flex-wrap gap-2">
        {builtIn.map((tag) => {
          const on = tags.includes(tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={on}
              disabled={!on && full}
              onClick={() => (on ? onChange(tags.filter((item) => item !== tag)) : add(tag))}
              className={cn(
                chip,
                on ? 'border-brand bg-surface-2 font-semibold' : 'border-border text-text-muted hover:bg-hover',
              )}
            >
              {on && <Icon name="check" className="size-3.5" />}
              {tagName(t, tag)}
            </button>
          );
        })}
        {tags
          .filter((tag) => !builtIn.includes(tag))
          .map((tag) => (
            <button
              key={tag}
              type="button"
              aria-label={t('Set_TagRemove', tag)}
              onClick={() => onChange(tags.filter((item) => item !== tag))}
              className={cn(chip, 'border-border-strong bg-surface-2 hover:bg-hover')}
            >
              {tag}
              <Icon name="close" className="size-3.5" />
            </button>
          ))}
      </div>
      <div className="mt-2 flex gap-2">
        <input
          value={text}
          maxLength={24}
          disabled={full}
          aria-label={t('Set_TagOwn')}
          placeholder={t('Set_TagOwn')}
          onChange={(event) => setText(event.target.value)}
          onKeyDown={(event) => {
            if (event.key !== 'Enter' && event.key !== ',') return;
            event.preventDefault();
            add(text);
          }}
          className={cn(inputClass, 'max-w-64')}
        />
        <Button disabled={!text.trim() || full} onClick={() => add(text)}>
          {t('Grp_Add')}
        </Button>
      </div>
      <p className="mt-1.5 text-caption text-text-subtle">{t('Set_TagsHint', maxTags)}</p>
    </fieldset>
  );
}

function PictureEditor({
  group,
  picture,
  onChange,
}: {
  group: Group;
  picture: Picture | undefined;
  onChange: (picture: Picture | undefined) => void;
}) {
  const t = useText();
  const { server } = useServer();
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const saved = groupImage(server.id, group);
  const choose = async (file: File | undefined) => {
    if (!file) return;
    try {
      onChange({ bitmap: await createImageBitmap(file), at: { zoom: 1, x: 0.5, y: 0.5 } });
    } catch {
      toast.error(t('Set_NotPicture'));
    }
  };
  const editing = picture && picture !== 'removed' ? picture : undefined;
  const shown = editing || (saved && picture !== 'removed');
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: dropping is an extra; the button does the same.
    <div
      onDragOver={(event) => {
        event.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(event) => {
        event.preventDefault();
        setOver(false);
        void choose(event.dataTransfer.files[0]);
      }}
    >
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        aria-label={t('Set_Choose')}
        onChange={(event) => {
          void choose(event.target.files?.[0]);
          event.target.value = '';
        }}
      />
      {editing ? (
        <Cropper picture={editing} onChange={onChange} />
      ) : shown && saved ? (
        <img src={saved} alt={t('Set_Picture')} className="aspect-2/1 w-full max-w-xl rounded-card object-cover" />
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className={cn(
            'grid w-full justify-items-center gap-1.5 rounded-card border-[1.5px] border-dashed border-border-strong bg-sunken px-4 py-9 text-center transition-colors duration-120 hover:border-brand hover:bg-hover',
            over && 'border-brand bg-hover',
          )}
        >
          <Icon name="up" className="size-6" />
          <span className="font-semibold">{t('Set_Drop')}</span>
          <span className="text-small text-text-subtle">{t('Set_DropHint')}</span>
        </button>
      )}
      {(shown || picture === 'removed') && (
        <div className="mt-3 flex flex-wrap gap-2">
          {shown && <Button onClick={() => input.current?.click()}>{t('Set_Another')}</Button>}
          {picture && saved ? (
            <Button onClick={() => onChange(undefined)}>{t('Set_Keep')}</Button>
          ) : (
            <Button className="text-danger" onClick={() => onChange(saved ? 'removed' : undefined)}>
              {t('Watch_Remove')}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function draw(canvas: HTMLCanvasElement, { bitmap, at }: Exclude<Picture, 'removed'>) {
  const { left, top, width, height } = place(bitmap, at);
  const context = canvas.getContext('2d');
  context?.clearRect(0, 0, frame.width, frame.height);
  context?.drawImage(bitmap, left, top, width, height);
}

function Cropper({
  picture,
  onChange,
}: {
  picture: Exclude<Picture, 'removed'>;
  onChange: (picture: Picture) => void;
}) {
  const t = useText();
  const box = useRef<HTMLDivElement>(null);
  const { bitmap, at } = picture;
  useEffect(() => {
    for (const canvas of box.current?.querySelectorAll('canvas') ?? []) draw(canvas, picture);
  }, [picture]);
  const shift = (dx: number, dy: number) => onChange({ bitmap, at: move(bitmap, at, dx, dy) });
  const drag = (event: PointerEvent<HTMLCanvasElement>) => {
    if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
    const scale = frame.width / event.currentTarget.clientWidth;
    shift(event.movementX * scale, event.movementY * scale);
  };
  const arrows: Record<string, [number, number]> = {
    ArrowLeft: [30, 0],
    ArrowRight: [-30, 0],
    ArrowUp: [0, 30],
    ArrowDown: [0, -30],
  };
  const canvas = (className: string) => (
    <canvas width={frame.width} height={frame.height} className={cn('object-cover', className)} />
  );
  return (
    <div ref={box} className="space-y-4">
      <canvas
        width={frame.width}
        height={frame.height}
        role="img"
        aria-label={t('Set_MoveHint')}
        tabIndex={0}
        onPointerDown={(event) => event.currentTarget.setPointerCapture(event.pointerId)}
        onPointerMove={drag}
        onKeyDown={(event) => {
          const by = arrows[event.key];
          if (!by) return;
          event.preventDefault();
          shift(...by);
        }}
        className="aspect-2/1 w-full max-w-xl cursor-grab touch-none rounded-card bg-surface-2 active:cursor-grabbing"
      />
      <p className="text-small text-text-subtle">{t('Set_MoveHint')}</p>
      <label className="flex max-w-xl items-center gap-3 text-small font-medium">
        {t('Set_Zoom')}
        <input
          type="range"
          min={100}
          max={300}
          value={at.zoom * 100}
          onChange={(event) => onChange({ bitmap, at: { ...at, zoom: Number(event.target.value) / 100 } })}
          className="min-h-10 flex-1 accent-brand"
        />
      </label>
      <div aria-hidden="true" className="flex flex-wrap items-end gap-4 text-caption text-text-subtle">
        <figure className="flex-1 basis-60">
          {canvas('h-16 w-full rounded-card')}
          <figcaption className="mt-1.5">{t('Set_OnPage')}</figcaption>
        </figure>
        <figure>
          {canvas('size-14 rounded-[6px]')}
          <figcaption className="mt-1.5">{t('Set_InList')}</figcaption>
        </figure>
        <figure>
          {canvas('size-6 rounded-[6px]')}
          <figcaption className="mt-1.5">{t('Set_InMenu')}</figcaption>
        </figure>
      </div>
    </div>
  );
}

/** Sends only the chosen part. */
async function upload(path: { guildId: string; groupId: string }, picture: Exclude<Picture, 'removed'>) {
  const canvas = Object.assign(document.createElement('canvas'), frame);
  draw(canvas, picture);
  // A browser that can't write WebP gives a PNG instead.
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/webp', 0.9));
  await client.put({
    url: '/api/v1/servers/{guildId}/groups/{groupId}/image',
    path,
    body: blob,
    bodySerializer: null,
    headers: { 'Content-Type': blob?.type ?? 'image/webp' },
    throwOnError: true,
  });
}

function CloseGroup({ group }: { group: Group }) {
  const t = useText();
  const navigate = useNavigate();
  const { server } = useServer();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState('');
  const close = useGroupChange({
    send: async () => {
      const result = await closeGroup({ path: { guildId: server.id, groupId: group.id }, throwOnError: true });
      await navigate({ to: '/servers/$serverId/groups', params: { serverId: server.id }, ignoreBlocker: true });
      return result;
    },
    done: () => t('Set_DoneClosed', group.name),
  });
  return (
    <div className="flex flex-wrap items-center gap-4">
      <p className="flex-1 basis-60 text-text-muted">{t('Set_CloseHint')}</p>
      <Button className="text-danger" onClick={() => setOpen(true)}>
        {t('Set_CloseAction')}
      </Button>
      <Confirm
        open={open}
        close={() => setOpen(false)}
        title={t('Set_CloseTitle', group.name)}
        action={t('Set_CloseAction')}
        busy={close.isPending}
        ready={typed.trim() === group.name}
        onConfirm={() => close.mutate()}
      >
        <p>{t('Set_CloseHint')}</p>
        <Field label={t('Set_CloseType', group.name)}>
          <input value={typed} onChange={(event) => setTyped(event.target.value)} className={inputClass} />
        </Field>
      </Confirm>
    </div>
  );
}
