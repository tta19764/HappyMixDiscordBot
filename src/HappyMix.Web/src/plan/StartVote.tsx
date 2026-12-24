import { useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { type MediaMatch, type PollPurpose, type PollSuggestion, startVote } from '@/api/generated';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { Button, IconButton } from '@/components/ui';
import { cn } from '@/lib/cn';
import type { TextKey } from '@/lib/textKey';
import { useDebounced } from '@/lib/useDebounced';
import { useText } from '@/lib/useText';
import { uuid } from '@/lib/uuid';
import { useServer } from '@/shell/ServerContext';
import { PeoplePicker } from './PeoplePicker';
import { Check, Choice, Field, inputClass, More, Segments, useChange } from './parts';

type Kind = Exclude<PollPurpose, 'appeal'>;
const kinds: [Kind, TextKey, TextKey][] = [
  ['choice', 'Start_Choice', 'Start_ChoiceHint'],
  ['play', 'Start_Play', 'Start_PlayHint'],
  ['buy', 'Start_Buy', 'Start_BuyHint'],
];
const media: [string, TextKey][] = [
  ['game', 'Start_Game'],
  ['film', 'Start_Film'],
  ['series', 'Start_Series'],
  ['anime', 'Start_Anime'],
];
const maxOptions = 10;
/** An option can carry its page: the name, then the address. */
const withUrl = (item: { label: string; url: string | null }) => (item.url ? `${item.label} ${item.url}` : item.label);

interface StartVoteProps {
  open: boolean;
  close: () => void;
  onStarted: () => void;
  /** The group the vote is for, unless another is picked. */
  forGroup?: string;
}

/** The form at the side, so the running votes stay in view. It keeps what was typed until a vote starts. */
export function StartVote({ open, close, onStarted, forGroup }: StartVoteProps) {
  const [attempt, setAttempt] = useState(0);
  return (
    <Form
      key={attempt}
      open={open}
      close={close}
      forGroup={forGroup}
      onStarted={() => {
        onStarted();
        close();
        // After the sheet has slid away, the next vote starts from an empty form.
        setTimeout(() => setAttempt((value) => value + 1), 300);
      }}
    />
  );
}

function Form({ open, close, onStarted, forGroup }: StartVoteProps) {
  const t = useText();
  const { server, queries } = useServer();
  const [requestId] = useState(uuid);
  const [kind, setKind] = useState<Kind>('choice');
  const [question, setQuestion] = useState('');
  const [game, setGame] = useState('');
  const [options, setOptions] = useState([
    { id: 1, text: '' },
    { id: 2, text: '' },
  ]);
  const [who, setWho] = useState<string>();
  const [people, setPeople] = useState<string[]>([]);
  const [minutes, setMinutes] = useState(1440);
  const [multiple, setMultiple] = useState(false);
  const [coinVotes, setCoinVotes] = useState(false);
  const [channel, setChannel] = useState<string>();

  const { data: groups = [] } = useQuery({ ...queries.eventGroups, enabled: open });
  const audience = who ?? forGroup ?? groups[0]?.id ?? 'everyone';
  const groupId = audience === 'everyone' || audience === 'chosen' ? undefined : audience;
  const { data: form } = useQuery({ ...queries.voteForm(groupId), enabled: open });
  const coins = useQuery(queries.votes).data?.coins;
  const filled = options.map((option) => option.text.trim()).filter(Boolean);
  const ready =
    (kind === 'choice' ? question.trim() && filled.length >= 2 : game.trim()) &&
    (audience !== 'chosen' || people.length > 0);

  const start = useChange({
    send: () =>
      startVote({
        path: { guildId: server.id },
        body: {
          requestId,
          purpose: kind,
          groupId: groupId ?? null,
          everyone: audience === 'everyone',
          people: audience === 'chosen' ? people : null,
          question: question.trim() || null,
          options: kind === 'choice' ? filled : null,
          game: game.trim() || null,
          multiple: kind === 'choice' && multiple,
          coinVotes: kind === 'choice' && coinVotes,
          minutes,
          channelId: groupId || audience === 'chosen' ? null : (channel ?? null) || null,
          postToGroupChannel: groupId !== undefined && channel !== '',
        },
        throwOnError: true,
      }),
    done: 'Vote_DoneStart',
    after: onStarted,
  });

  /** Fills the first empty option, or adds one. */
  const addOption = (text: string) => {
    const empty = options.find((option) => !option.text.trim());
    if (empty) setOptions(options.map((option) => (option === empty ? { ...option, text } : option)));
    else if (options.length < maxOptions)
      setOptions([...options, { id: Math.max(...options.map((option) => option.id)) + 1, text }]);
  };
  const suggestions = (kind === 'choice' ? form?.suggestions : form?.games) ?? [];
  return (
    <Sheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={t('Vote_Start')}
      footer={
        <Button
          variant="primary"
          className="w-full"
          busy={start.isPending}
          disabled={!ready}
          onClick={() => start.mutate()}
        >
          {t('Start_Go')}
        </Button>
      }
    >
      <form
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          if (ready && !start.isPending) start.mutate();
        }}
      >
        <fieldset className="space-y-2">
          <legend className="mb-1.5 text-small font-medium">{t('Start_Kind')}</legend>
          {kinds.map(([value, label, hint]) => (
            <Choice key={value} aria-pressed={kind === value} onClick={() => setKind(value)}>
              <span>
                <span className="block font-semibold">{t(label)}</span>
                <span className="block text-small text-text-subtle">{t(hint)}</span>
              </span>
            </Choice>
          ))}
        </fieldset>
        {kind === 'choice' ? (
          <>
            <Field label={t('Start_Question')}>
              <input
                maxLength={120}
                value={question}
                onChange={(event) => setQuestion(event.target.value)}
                placeholder={t('Start_QuestionExample')}
                className={inputClass}
              />
            </Field>
            <fieldset className="space-y-2">
              <legend className="mb-1.5 text-small font-medium">{t('Start_Options')}</legend>
              {options.map((option, index) => (
                <div key={option.id} className="flex gap-2">
                  <input
                    maxLength={300}
                    value={option.text}
                    onChange={(event) =>
                      setOptions(
                        options.map((item) => (item === option ? { ...item, text: event.target.value } : item)),
                      )
                    }
                    aria-label={t('Start_Option', index + 1)}
                    placeholder={index === 0 ? t('Start_OptionHint') : t('Start_Option', index + 1)}
                    className={inputClass}
                  />
                  {options.length > 2 && (
                    <IconButton
                      label={t('Start_RemoveOption', index + 1)}
                      onClick={() => setOptions(options.filter((item) => item !== option))}
                      className="border-transparent"
                    >
                      <Icon name="close" />
                    </IconButton>
                  )}
                </div>
              ))}
              {options.length < maxOptions && (
                <Button
                  onClick={() =>
                    setOptions([...options, { id: Math.max(...options.map((option) => option.id)) + 1, text: '' }])
                  }
                >
                  <Icon name="plus" />
                  {t('Start_AddOption')}
                </Button>
              )}
            </fieldset>
          </>
        ) : (
          <Field label={t('Start_GameName')}>
            <input
              maxLength={300}
              value={game}
              onChange={(event) => setGame(event.target.value)}
              placeholder={t('Start_GameExample')}
              className={inputClass}
            />
          </Field>
        )}
        <Suggestions
          items={suggestions}
          taken={kind === 'choice' ? filled : [game]}
          onPick={(item) => (kind === 'choice' ? addOption(withUrl(item)) : setGame(withUrl(item)))}
        />
        <FindTitle
          key={kind}
          kinds={kind === 'choice' ? media : media.slice(0, 1)}
          onPick={(item) => {
            const text = withUrl({ label: item.title, url: item.url });
            if (kind === 'choice') addOption(text);
            else setGame(text);
          }}
        />
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label={t('Start_Who')}>
            <select value={audience} onChange={(event) => setWho(event.target.value)} className={inputClass}>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
              <option value="everyone">{t('Start_Everyone')}</option>
              <option value="chosen">{t('Start_Chosen')}</option>
            </select>
          </Field>
          <Field label={t('Start_Ends')}>
            <select value={minutes} onChange={(event) => setMinutes(Number(event.target.value))} className={inputClass}>
              {[1, 3, 12].map((hours) => (
                <option key={hours} value={hours * 60}>
                  {t.count('Start_InHours', hours)}
                </option>
              ))}
              {[1, 3, 7, 14].map((days) => (
                <option key={days} value={days * 1440}>
                  {t.count('Start_InDays', days)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {audience === 'chosen' && <PeoplePicker value={people} onChange={setPeople} max={100} />}
        <More>
          {kind === 'choice' && (
            <>
              <Check
                label={t('Start_Several')}
                checked={multiple}
                onChange={(event) => setMultiple(event.target.checked)}
              />
              {coins && (
                <Check
                  label={t('Start_Coins')}
                  hint={t('Start_CoinsHint')}
                  checked={coinVotes}
                  onChange={(event) => setCoinVotes(event.target.checked)}
                />
              )}
            </>
          )}
          {groupId && form?.groupChannel && (
            <Check
              label={t('Start_PostIn', `#${form.groupChannel.name}`)}
              checked={channel !== ''}
              onChange={(event) => setChannel(event.target.checked ? undefined : '')}
            />
          )}
          {audience === 'everyone' && form && form.channels.length > 0 && (
            <Field label={t('Start_Channel')}>
              <select value={channel ?? ''} onChange={(event) => setChannel(event.target.value)} className={inputClass}>
                <option value="">{t('Start_NoChannel')}</option>
                {form.channels.map((item) => (
                  <option key={item.id} value={item.id}>
                    #{item.name}
                  </option>
                ))}
              </select>
            </Field>
          )}
          {audience === 'chosen' && <p className="text-small text-text-subtle">{t('Start_Private')}</p>}
        </More>
      </form>
    </Sheet>
  );
}

function Suggestions({
  items,
  taken,
  onPick,
}: {
  items: PollSuggestion[];
  taken: string[];
  onPick: (item: PollSuggestion) => void;
}) {
  const t = useText();
  const left = items.filter((item) => !taken.includes(withUrl(item))).slice(0, 8);
  if (left.length === 0) return null;
  return (
    <div>
      <p className="mb-1.5 text-small font-medium">{t('Start_Suggestions')}</p>
      <ul className="flex flex-wrap gap-1.5">
        {left.map((item) => (
          <li key={withUrl(item)} className="max-w-full">
            <Button onClick={() => onPick(item)} className="min-h-8 max-w-full px-3 max-md:min-h-10">
              <span className="truncate">{item.label}</span>
              {(item.wanted ?? 0) > 0 && (
                <span className="text-text-subtle" title={t.count('Start_Wanted', item.wanted ?? 0)}>
                  {item.wanted}
                </span>
              )}
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Finds a title in the game, film and anime catalogs, for its picture and page. */
function FindTitle({ kinds, onPick }: { kinds: [string, TextKey][]; onPick: (item: MediaMatch) => void }) {
  const t = useText();
  const { queries } = useServer();
  const [kind, setKind] = useState(kinds[0]?.[0] ?? 'game');
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const { data, isFetching, isError } = useQuery({
    ...queries.media(kind, search),
    placeholderData: (old) => (search ? old : undefined),
  });
  return (
    <More label={t('Start_Find')}>
      {kinds.length > 1 && (
        <Segments
          label={t('Start_Find')}
          fill
          value={kind}
          onChange={setKind}
          options={kinds.map(([value, label]) => ({ value, label: t(label) }))}
        />
      )}
      <input
        type="search"
        value={text}
        onChange={(event) => setText(event.target.value)}
        aria-label={t('Start_FindTitle')}
        placeholder={t('Start_FindTitle')}
        className={inputClass}
      />
      <ul className={cn('space-y-1', isFetching && 'opacity-60')}>
        {search.length > 1 &&
          data?.slice(0, 6).map((item) => (
            <li key={`${item.url}${item.title}`}>
              <button
                type="button"
                onClick={() => {
                  onPick(item);
                  setText('');
                }}
                className="icon-host flex min-h-12 w-full items-center gap-3 rounded-control px-2 py-1.5 text-left hover:bg-hover"
              >
                <span className="h-10 w-14 shrink-0 overflow-hidden rounded-[3px] bg-surface-2">
                  {item.imageUrl && (
                    <img src={item.imageUrl} alt="" loading="lazy" className="size-full object-cover" />
                  )}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {item.title} {item.year && <span className="text-text-subtle">{item.year}</span>}
                </span>
                <Icon name="plus" className="size-4 text-text-subtle" />
              </button>
            </li>
          ))}
      </ul>
      {search.length > 1 && !isFetching && (isError || data?.length === 0) && (
        <p className="text-small text-text-muted">{t(isError ? 'Error_Block' : 'Search_None')}</p>
      )}
    </More>
  );
}
