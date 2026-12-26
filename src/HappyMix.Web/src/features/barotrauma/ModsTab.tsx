import { closestCenter, DndContext, KeyboardSensor, PointerSensor, useSensor, useSensors } from '@dnd-kit/core';
import {
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useQuery } from '@tanstack/react-query';
import { type ChangeEvent, type ComponentProps, type FormEvent, useRef, useState } from 'react';
import { toast } from 'sonner';
import {
  addModNote,
  addMods,
  getModFile,
  type ModRow,
  type ModsPage,
  orderMods,
  removeMod,
  removeModNote,
  setModCollection,
  setMyMods,
  voteMod,
} from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Badge, Button, Card, IconButton, LinkButton } from '@/components/ui';
import { Confirm } from '@/groups/parts';
import { cn } from '@/lib/cn';
import { useText } from '@/lib/useText';
import { Avatars, Empty, Field, inputClass, Loaded, Segments, useChange } from '@/plan/parts';
import { useServer } from '@/shell/ServerContext';
import {
  addedText,
  authorPage,
  compared,
  everything,
  idsInFile,
  inOrder,
  isFiltered,
  type ModFilter,
  makeCollection,
  modParts,
  moved,
  readiness,
  shownMods,
  shows,
  sizeText,
  totalSize,
  withOwned,
  withoutMod,
  withVote,
  workshop,
} from './mods';

/** The mods everyone should have, in load order, and who still misses which. */
export function ModsTab() {
  const { queries } = useServer();
  const [group, setGroup] = useState<string>();
  const query = useQuery(queries.mods(group));
  return (
    <Loaded query={query} skeleton="h-96">
      {(page) => <Mods key={group} page={page} group={group} onGroup={setGroup} />}
    </Loaded>
  );
}

function useMods(group: string | undefined) {
  const { server, queries } = useServer();
  return { path: { guildId: server.id }, query: { groupId: group }, list: queries.mods(group) };
}

function Mods({
  page,
  group,
  onGroup,
}: {
  page: ModsPage;
  group: string | undefined;
  onGroup: (id: string | undefined) => void;
}) {
  const t = useText();
  const { person, format } = useServer();
  const { path, query, list } = useMods(group);
  const [filter, setFilter] = useState<ModFilter>(everything);
  const [adding, setAdding] = useState(false);
  const mods = shownMods(page, filter);
  const filtered = isFiltered(filter);
  const mine = page.mods.filter(({ owners }) => owners.includes(page.me)).length;
  const order = useChange<string[]>({
    refresh: modParts,
    send: (modIds) => orderMods({ path, query, body: { modIds }, throwOnError: true }),
    show: (ids, set) => set(list, inOrder(ids)),
  });
  const own = useChange<{ have: string[]; haveNot: string[] }>({
    refresh: modParts,
    send: (body) => setMyMods({ path, body, throwOnError: true }),
    show: ({ have, haveNot }, set) => set(list, withOwned(have, haveNot)),
  });
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const ids = page.mods.map(({ id }) => id);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end gap-3">
        <p className="max-w-prose flex-1 basis-72 text-text-muted">{t('Baro_ModsLead')}</p>
        {page.lists.length > 1 && (
          <Field label={t('Baro_ModList')} className="max-md:w-full">
            <select
              value={group ?? ''}
              onChange={(event) => onGroup(event.target.value || undefined)}
              className={cn(inputClass, 'md:w-56')}
            >
              {page.lists.map(({ groupId, name, count }) => (
                <option key={groupId ?? ''} value={groupId ?? ''}>
                  {`${name ?? t('Baro_ModServer')} (${count})`}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Button variant="primary" className="max-md:w-full" onClick={() => setAdding(true)}>
          <Icon name="plus" />
          {t('Baro_ModAdd')}
        </Button>
      </div>
      {page.mods.length === 0 ? (
        <Empty title={t('Baro_ModsEmpty')} body={t('Baro_ModsEmptyLead')} />
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="space-y-3 p-4">
              <h2 className="text-heading font-semibold">{t('Baro_ModWho')}</h2>
              <p role="status" className="text-small text-text-muted">
                {`${t('Baro_ModMine', mine, page.mods.length)} · ${sizeText(t, totalSize(page.mods), format.number)}`}
              </p>
              <div className="flex flex-wrap gap-2">
                {mine < page.mods.length && (
                  <Button onClick={() => own.mutate({ have: ids, haveNot: [] })}>
                    <Icon name="check" />
                    {t('Baro_ModHaveAll')}
                  </Button>
                )}
                <Compare page={page} onDone={(result) => own.mutate(result)} />
              </div>
              <p className="text-caption text-text-subtle">{t('Baro_ModWhoLead')}</p>
              <ul className="grid gap-2 sm:grid-cols-2">
                {readiness(page).map(({ id, missing }) => (
                  <li key={id}>
                    <button
                      type="button"
                      aria-pressed={filter.person === id}
                      onClick={() => setFilter({ ...filter, person: filter.person === id ? undefined : id })}
                      className="flex min-h-11 w-full items-center gap-2.5 rounded-control border border-border px-2.5 py-1.5 text-left text-small hover:border-border-hover aria-pressed:border-brand aria-pressed:ring-1 aria-pressed:ring-brand"
                    >
                      <Avatars ids={[id]} />
                      <span className="min-w-0">
                        <span className="block font-medium wrap-anywhere">{person(id).name}</span>
                        <span className={cn('block text-caption', missing > 0 ? 'text-warn' : 'text-mint')}>
                          {missing > 0 ? t('Baro_ModLacks', missing) : t('Baro_ModReady')}
                        </span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
            <GetThem page={page} group={group} />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="search"
              aria-label={t('Baro_ModFind')}
              placeholder={t('Baro_ModFind')}
              value={filter.find}
              onChange={(event) => setFilter({ ...filter, find: event.target.value })}
              className={cn(inputClass, 'md:w-64')}
            />
            <Segments
              label={t('Baro_ModShow')}
              value={filter.show}
              options={shows.map((value) => ({ value, label: t(`Baro_ModShow_${value}`) }))}
              onChange={(show) => setFilter({ ...filter, show })}
            />
            <p className="text-caption text-text-subtle">{t(filtered ? 'Baro_ModOrderNote' : 'Baro_ModSort')}</p>
          </div>
          {mods.length === 0 && <p className="text-text-muted">{t('Baro_ModNoneFound')}</p>}
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={({ active, over }) => {
              if (over && active.id !== over.id)
                order.mutate(moved(ids, ids.indexOf(String(active.id)), ids.indexOf(String(over.id))));
            }}
          >
            <SortableContext items={ids} strategy={verticalListSortingStrategy} disabled={filtered}>
              <ol className="space-y-2">
                {mods.map((mod) => (
                  <Mod
                    key={mod.id}
                    mod={mod}
                    me={page.me}
                    group={group}
                    place={filtered ? undefined : ids.indexOf(mod.id) + 1}
                    onOwn={(have) =>
                      own.mutate(have ? { have: [mod.id], haveNot: [] } : { have: [], haveNot: [mod.id] })
                    }
                  />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        </>
      )}
      <Sheet open={adding} onOpenChange={setAdding} title={t('Baro_ModAdd')} description={t('Baro_ModsEmptyLead')}>
        <Add group={group} close={() => setAdding(false)} />
      </Sheet>
    </div>
  );
}

function useAdd(group: string | undefined, after?: () => void) {
  const t = useText();
  const { path, query } = useMods(group);
  return useChange<string>({
    refresh: modParts,
    send: async (text) => {
      const { data } = await addMods({ path, query, body: { text }, throwOnError: true });
      (data.added > 0 ? toast.success : toast.info)(addedText(t, data));
    },
    after,
  });
}

/** A file is only read here; the server gets its text or its numbers. */
function FileButton({
  label,
  onText,
  ...props
}: { label: string; onText: (text: string) => void } & ComponentProps<typeof Button>) {
  const input = useRef<HTMLInputElement>(null);
  const read = async ({ target }: ChangeEvent<HTMLInputElement>) => {
    const text = await target.files?.[0]?.text();
    target.value = '';
    if (text !== undefined) onText(text);
  };
  return (
    <>
      <Button onClick={() => input.current?.click()} {...props}>
        <Icon name="logs" />
        {label}
      </Button>
      <input
        ref={input}
        type="file"
        accept=".xml,.txt"
        aria-label={label}
        onChange={(event) => void read(event)}
        hidden
      />
    </>
  );
}

function Add({ group, close }: { group: string | undefined; close: () => void }) {
  const t = useText();
  const [text, setText] = useState('');
  const add = useAdd(group, close);
  const send = (event: FormEvent) => {
    event.preventDefault();
    if (text.trim()) add.mutate(text);
  };
  return (
    <form onSubmit={send} className="space-y-4">
      <Field label={t('Baro_ModAddText')} hint={t('Baro_ModAddHint')}>
        <textarea
          rows={6}
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder="https://steamcommunity.com/sharedfiles/filedetails/?id=…"
          className={cn(inputClass, 'py-2')}
        />
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" variant="primary" busy={add.isPending} disabled={!text.trim()} className="flex-1">
          {t('Baro_ModAdd')}
        </Button>
        <FileButton label={t('Baro_ModAddFile')} onText={(file) => add.mutate(file)} />
      </div>
    </form>
  );
}

/** Marks what someone has by the game's own file. */
function Compare({
  page,
  onDone,
}: {
  page: ModsPage;
  onDone: (result: { have: string[]; haveNot: string[] }) => void;
}) {
  const t = useText();
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button onClick={() => setOpen(true)}>{t('Baro_ModCompare')}</Button>
      <Sheet open={open} onOpenChange={setOpen} title={t('Baro_ModCompare')} description={t('Baro_ModCompareLead')}>
        <FileButton
          label={t('Baro_ModAddFile')}
          variant="primary"
          onText={(text) => {
            const ids = idsInFile(text);
            if (ids.length === 0) return void toast.error(t('Baro_ModNoIds'));
            const result = compared(page, ids);
            onDone(result);
            toast.success(t('Baro_ModCompared', result.have.length, page.mods.length));
            setOpen(false);
          }}
        />
      </Sheet>
    </>
  );
}

/** How everyone gets the same set: a collection to subscribe to, and a file that puts the mods in order. */
function GetThem({ page, group }: { page: ModsPage; group: string | undefined }) {
  const t = useText();
  const { format } = useServer();
  const { path, query } = useMods(group);
  const [link, setLink] = useState('');
  const { collection } = page;
  const add = useAdd(group);
  const set = useChange<string | null>({
    refresh: modParts,
    send: (value) => setModCollection({ path, query, body: { link: value }, throwOnError: true }),
    after: () => setLink(''),
  });
  const save = useChange({
    refresh: [],
    send: async () => {
      const { data } = await getModFile({ path, query, throwOnError: true });
      const address = URL.createObjectURL(new Blob([data.content], { type: 'application/xml' }));
      Object.assign(document.createElement('a'), { href: address, download: data.name }).click();
      setTimeout(() => URL.revokeObjectURL(address), 1000);
    },
  });
  const title = (id: string) => page.mods.find((mod) => mod.id === id)?.title ?? id;
  return (
    <Card className="space-y-3 p-4">
      <h2 className="text-heading font-semibold">{t('Baro_ModGet')}</h2>
      <ol className="list-decimal space-y-2 pl-5 text-small marker:font-semibold">
        <li>{t('Baro_ModStep1')}</li>
        <li>{t('Baro_ModStep2')}</li>
        <li>{t('Baro_ModStep3')}</li>
      </ol>
      <div className="flex flex-wrap gap-2">
        {collection && (
          <LinkButton href={workshop(collection.id)} target="_blank" rel="noreferrer" variant="primary">
            {t('Baro_ModCollectionOpen')}
            <Icon name="external" />
          </LinkButton>
        )}
        <Button busy={save.isPending} onClick={() => save.mutate()}>
          {t('Baro_ModFile')}
        </Button>
      </div>
      {collection ? (
        <div className="space-y-2 text-small">
          {collection.missing.length > 0 ? (
            <p className="text-warn">{t('Baro_ModCollectionMissing', format.list(collection.missing.map(title)))}</p>
          ) : (
            <p className="text-mint">{t('Baro_ModCollectionSame')}</p>
          )}
          {collection.extra.length > 0 && (
            <p>
              {t('Baro_ModCollectionExtra', collection.extra.length)}{' '}
              <button
                type="button"
                className="font-medium underline underline-offset-2"
                onClick={() => add.mutate(collection.extra.join(' '))}
              >
                {t('Baro_ModCollectionTake')}
              </button>
            </p>
          )}
          <button
            type="button"
            className="min-h-9 text-text-subtle underline underline-offset-2"
            onClick={() => set.mutate(null)}
          >
            {t('Baro_ModCollectionForget')}
          </button>
        </div>
      ) : (
        <form
          className="space-y-2 border-t border-border pt-3"
          onSubmit={(event) => {
            event.preventDefault();
            if (link.trim()) set.mutate(link);
          }}
        >
          <p className="text-small text-text-muted">
            {t('Baro_ModCollectionNone')}{' '}
            <a href={makeCollection} target="_blank" rel="noreferrer" className="underline underline-offset-2">
              {t('Baro_ModCollectionMake')}
            </a>
          </p>
          <div className="flex gap-2">
            <input
              aria-label={t('Baro_ModCollectionLink')}
              placeholder={t('Baro_ModCollectionLink')}
              value={link}
              onChange={(event) => setLink(event.target.value)}
              className={inputClass}
            />
            <Button type="submit" busy={set.isPending} disabled={!link.trim()}>
              {t('Plan_Save')}
            </Button>
          </div>
        </form>
      )}
      <p className="border-t border-border pt-3 text-caption text-text-subtle">{t('Baro_ModJoin')}</p>
    </Card>
  );
}

const small =
  'inline-flex min-h-9 items-center gap-1.5 rounded-control border border-border px-2.5 text-small font-medium text-text-muted transition-colors duration-120 hover:border-border-hover hover:text-text aria-pressed:border-border-strong aria-pressed:bg-sunken aria-pressed:text-text max-md:min-h-11';

function Mod({
  mod,
  me,
  group,
  place,
  onOwn,
}: {
  mod: ModRow;
  me: string;
  group: string | undefined;
  /** Where it stands; without it the list is filtered and can't be sorted. */
  place: number | undefined;
  onOwn: (have: boolean) => void;
}) {
  const t = useText();
  const { format } = useServer();
  const { path, query, list } = useMods(group);
  const [asking, setAsking] = useState(false);
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } = useSortable({
    id: mod.id,
  });
  const title = mod.title ?? mod.id;
  const have = mod.owners.includes(me);
  const add = useAdd(group);
  const vote = useChange<boolean | null>({
    refresh: modParts,
    send: (value) => voteMod({ path: { ...path, modId: mod.id }, query, body: { for: value }, throwOnError: true }),
    show: (value, set) => set(list, withVote(mod.id, value)),
  });
  const remove = useChange({
    refresh: modParts,
    send: () => removeMod({ path: { ...path, modId: mod.id }, query, throwOnError: true }),
    show: (_, set) => set(list, withoutMod(mod.id)),
  });
  const facts = [
    mod.size > 0 && sizeText(t, mod.size, format.number),
    mod.updatedAt && !mod.gone && t('Baro_ModUpdated', format.ago(mod.updatedAt)),
    ...mod.tags.slice(0, 3),
  ].filter(Boolean);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={cn(
        'rounded-card border border-border bg-surface',
        isDragging && 'relative z-10 border-border-hover shadow-float',
      )}
    >
      <div className="flex gap-3 p-3">
        {place && (
          <button
            type="button"
            ref={setActivatorNodeRef}
            {...attributes}
            {...listeners}
            aria-label={t('Baro_ModMove', title)}
            className="-my-1 -ml-1 flex w-9 shrink-0 cursor-grab touch-none flex-col items-center justify-center gap-1 rounded-control text-small text-text-subtle hover:bg-hover hover:text-text active:cursor-grabbing"
          >
            {place}
            <Icon name="grip" />
          </button>
        )}
        <span
          aria-hidden="true"
          className="grid size-20 shrink-0 place-items-center overflow-hidden rounded-control bg-surface-2 text-text-subtle md:size-24"
        >
          {mod.picture ? (
            <img src={mod.picture} alt="" loading="lazy" className="size-full object-cover" />
          ) : (
            <Icon name="crate" className="size-7" />
          )}
        </span>
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-start gap-2">
            <h3 className="min-w-0 flex-1 font-semibold wrap-anywhere">
              <a
                href={workshop(mod.id)}
                target="_blank"
                rel="noreferrer"
                className="hover:underline hover:underline-offset-2"
              >
                {title}
              </a>
            </h3>
            {mod.canRemove && (
              <IconButton
                label={t('Baro_ModRemove', title)}
                onClick={() => setAsking(true)}
                className="-mt-1 -mr-1 -mb-2 border-transparent text-text-subtle"
              >
                <Icon name="bin" />
              </IconButton>
            )}
          </div>
          <p className="text-caption text-text-subtle">
            {mod.author && mod.authorId && (
              <>
                <a
                  href={authorPage(mod.authorId)}
                  target="_blank"
                  rel="noreferrer"
                  className="hover:underline hover:underline-offset-2"
                >
                  {t('Baro_ModBy', mod.author)}
                </a>
                {' · '}
              </>
            )}
            {mod.title ? facts.join(' · ') : t('Baro_ModNoInfo')}
          </p>
          {mod.about && <p className="line-clamp-2 text-small text-text-muted max-md:hidden">{mod.about}</p>}
          {mod.gone && <Badge tone="warn">{t('Baro_ModGone')}</Badge>}
          {mod.needs.map(({ id, title: name }) => (
            <p key={id} className="text-small text-warn">
              {t('Baro_ModNeeds', name ?? id)}{' '}
              <button type="button" className="font-medium underline underline-offset-2" onClick={() => add.mutate(id)}>
                {t('Baro_ModAddOne', name ?? id)}
              </button>
            </p>
          ))}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
        <button
          type="button"
          aria-pressed={have}
          aria-label={t('Baro_ModHaveNamed', title)}
          onClick={() => onOwn(!have)}
          className={cn(small, 'aria-pressed:border-mint aria-pressed:text-mint')}
        >
          <Icon name={have ? 'check' : 'plus'} className="size-4" />
          {t('Baro_ModHave')}
        </button>
        <span className="max-md:order-last">
          <Avatars ids={mod.owners} max={6} />
        </span>
        <span className="flex gap-2 md:ml-auto">
          <button
            type="button"
            aria-pressed={mod.for.includes(me)}
            aria-label={t('Baro_ModForNamed', title)}
            onClick={() => vote.mutate(mod.for.includes(me) ? null : true)}
            className={small}
          >
            {t('Baro_ModFor')}
            <b>{mod.for.length}</b>
          </button>
          <button
            type="button"
            aria-pressed={mod.against.includes(me)}
            aria-label={t('Baro_ModAgainstNamed', title)}
            onClick={() => vote.mutate(mod.against.includes(me) ? null : false)}
            className={small}
          >
            {t('Baro_ModAgainst')}
            <b>{mod.against.length}</b>
          </button>
        </span>
        <Notes mod={mod} group={group} />
      </div>
      <Confirm
        open={asking}
        close={() => setAsking(false)}
        title={t('Baro_ModRemove', title)}
        action={t('Baro_ModRemoveYes')}
        onConfirm={() => {
          setAsking(false);
          remove.mutate();
        }}
      >
        <p>{t('Baro_ModRemoveLead')}</p>
      </Confirm>
    </li>
  );
}

function Notes({ mod, group }: { mod: ModRow; group: string | undefined }) {
  const t = useText();
  const { person, format } = useServer();
  const { path, query } = useMods(group);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const send = useChange({
    refresh: modParts,
    send: () => addModNote({ path: { ...path, modId: mod.id }, query, body: { text }, throwOnError: true }),
    after: () => setText(''),
  });
  const remove = useChange<string>({
    refresh: modParts,
    send: (noteId) => removeModNote({ path: { ...path, noteId }, query, throwOnError: true }),
  });
  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-label={t('Baro_ModNotesNamed', mod.title ?? mod.id, mod.notes.length)}
        onClick={() => setOpen(!open)}
        className={small}
      >
        {t('Baro_ModNotes')}
        <b>{mod.notes.length}</b>
      </button>
      {open && (
        <div className="basis-full space-y-3 pt-1">
          {mod.notes.length > 0 && (
            <ul className="space-y-3">
              {mod.notes.map((note) => (
                <li key={note.id} className="flex gap-2.5 text-small">
                  <Avatars ids={[note.userId]} />
                  <div className="min-w-0 flex-1">
                    <p className="text-caption text-text-subtle">
                      <b className="text-text">{person(note.userId).name}</b> · {format.ago(note.at)}
                    </p>
                    <p className="whitespace-pre-wrap wrap-anywhere">{note.text}</p>
                  </div>
                  {note.canRemove && (
                    <IconButton
                      label={t('Baro_ModNoteRemove')}
                      onClick={() => remove.mutate(note.id)}
                      className="border-transparent text-text-subtle"
                    >
                      <Icon name="close" />
                    </IconButton>
                  )}
                </li>
              ))}
            </ul>
          )}
          <form
            className="flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              if (text.trim()) send.mutate();
            }}
          >
            <input
              aria-label={t('Baro_ModNoteText')}
              placeholder={t('Baro_ModNoteText')}
              value={text}
              maxLength={500}
              onChange={(event) => setText(event.target.value)}
              className={inputClass}
            />
            <Button type="submit" busy={send.isPending} disabled={!text.trim()}>
              {t('Baro_ModNoteSend')}
            </Button>
          </form>
        </div>
      )}
    </>
  );
}
