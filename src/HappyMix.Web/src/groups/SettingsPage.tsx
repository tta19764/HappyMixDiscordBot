import { useBlocker, useNavigate } from '@tanstack/react-router';
import { type ReactNode, useState } from 'react';
import {
  closeGroup,
  type GroupPage as Group,
  type GroupAbout,
  type GroupPicture,
  removeGroupImage,
  saveGroupAbout,
} from '@/api/generated';
import { frames } from '@/components/crop';
import { Icon } from '@/components/Icon';
import { type Picture, PicturePicker, upload } from '@/components/PicturePicker';
import { Button, Card } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/i18n';
import { useText } from '@/lib/useText';
import { Field, inputClass } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import { tagName } from './GroupsPage';
import { Block, Confirm, Toggle, useGroupChange } from './parts';
import { groupCover, groupImage, groupPath } from './tile';

const maxTags = 8;
const builtIn = ['games', 'series', 'films', 'anime'];
const sections: [string, TextKey][] = [
  ['about', 'Set_About'],
  ['picture', 'Set_Pictures'],
  ['joining', 'Set_Joining'],
  ['close', 'Set_Close'],
];

const kinds = ['image', 'background'] as const;

export function SettingsPage({ group }: { group: Group }) {
  const t = useText();
  const { server } = useServer();
  const path = { guildId: server.id, groupId: group.id };
  const [edit, setEdit] = useState<Partial<GroupAbout>>({});
  const [pictures, setPictures] = useState<Partial<Record<GroupPicture, Picture>>>({});
  const saved: GroupAbout = { description: group.description ?? '', tags: group.tags, open: group.open };
  const about = { ...saved, ...edit };
  const changed = JSON.stringify(about) !== JSON.stringify(saved);
  const dirty = changed || kinds.some((kind) => pictures[kind]);
  const discard = () => {
    setEdit({});
    setPictures({});
  };
  const save = useGroupChange({
    send: async () => {
      if (changed) await saveGroupAbout({ path, body: about, throwOnError: true });
      for (const kind of kinds) {
        const picture = pictures[kind];
        if (picture === 'removed') await removeGroupImage({ path: { ...path, picture: kind }, throwOnError: true });
        else if (picture) await upload(`${groupPath(server.id, group.id)}/${kind}`, frames[kind], picture);
      }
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
          <div className="space-y-6">
            {kinds.map((kind) => (
              <PicturePicker
                key={kind}
                frame={frames[kind]}
                {...shapes[kind]}
                saved={
                  kind === 'image' ? groupImage(server.id, group) : group.backgroundAt && groupCover(server.id, group)
                }
                picture={pictures[kind]}
                onChange={(picture) => setPictures({ ...pictures, [kind]: picture })}
              />
            ))}
          </div>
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

const shapes = {
  image: {
    title: 'Set_Main',
    hint: 'Set_MainHint',
    shape: 'aspect-square w-full max-w-60',
    samples: [
      ['size-16', 'Set_OnPage'],
      ['size-11', 'Set_InList'],
      ['size-6', 'Set_InMenu'],
    ],
  },
  background: {
    title: 'Set_Background',
    hint: 'Set_BackgroundHint',
    shape: 'aspect-3/1 w-full max-w-2xl',
    samples: [
      ['h-20 w-full max-w-lg', 'Set_OnPage'],
      ['h-16 w-56', 'Set_OnCard'],
    ],
  },
} as const;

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
