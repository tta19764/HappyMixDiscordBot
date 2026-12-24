import { useQuery } from '@tanstack/react-query';
import { randomUUID } from 'expo-crypto';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { type MediaMatch, type PollPurpose, startVote } from '@/api/generated';
import { useChange } from '../../src/changes';
import { Choice, PeoplePicker } from '../../src/pickers';
import { useServer, useText } from '../../src/server';
import type { TextKey } from '../../src/text';
import {
  BackButton,
  Button,
  Card,
  IconButton,
  Input,
  Picture,
  Screen,
  Section,
  Segments,
  Toggle,
  Txt,
} from '../../src/ui';
import { useDebounced } from '../../src/useDebounced';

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

export default function NewVote() {
  const t = useText();
  const { server, queries } = useServer();
  const { groupId: forGroup } = useLocalSearchParams<{ groupId?: string }>();
  const [requestId] = useState(randomUUID);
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

  const groups = useQuery(queries.eventGroups);
  const audience = who ?? forGroup ?? groups.data?.[0]?.id ?? 'everyone';
  const groupId = audience === 'everyone' || audience === 'chosen' ? undefined : audience;
  const { data: form } = useQuery({ ...queries.voteForm(groupId), enabled: !groups.isPending });
  const coins = useQuery(queries.votes).data?.coins;
  const filled = options.map((option) => option.text.trim()).filter(Boolean);
  // Who votes isn't known until the groups are here.
  const ready =
    !groups.isPending &&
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
          channelId: audience === 'everyone' ? channel || null : null,
          postToGroupChannel: groupId !== undefined && channel !== '',
        },
        throwOnError: true,
      }),
    done: () => t('Vote_DoneStart'),
    after: () => (router.canGoBack() ? router.back() : router.replace('/votes')),
    parts: [['plan'], ['home'], ['groups']],
  });

  const another = (text: string) => [...options, { id: Math.max(...options.map(({ id }) => id)) + 1, text }];
  /** Fills the first empty option, or adds one. */
  const pick = (text: string) => {
    if (kind !== 'choice') return setGame(text);
    const empty = options.find((option) => !option.text.trim());
    if (empty) setOptions(options.map((option) => (option === empty ? { ...option, text } : option)));
    else if (options.length < maxOptions) setOptions(another(text));
  };
  const taken = kind === 'choice' ? filled : [game];
  const suggestions = ((kind === 'choice' ? form?.suggestions : form?.games) ?? [])
    .filter((item) => !taken.includes(withUrl(item)))
    .slice(0, 8);
  return (
    <Screen>
      <BackButton to="/votes" />
      <Txt size="title">{t('Vote_Start')}</Txt>
      <Section title={t('Start_Kind')}>
        {kinds.map(([value, label, hint]) => (
          <Choice
            key={value}
            label={t(label)}
            hint={t(hint)}
            selected={kind === value}
            onPress={() => setKind(value)}
          />
        ))}
      </Section>
      <Card style={{ gap: 12 }}>
        {kind === 'choice' ? (
          <>
            <Input
              label={t('Start_Question')}
              value={question}
              onChangeText={setQuestion}
              maxLength={120}
              placeholder={t('Start_QuestionExample')}
              autoCorrect
            />
            {options.map((option, index) => (
              <View key={option.id} style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 4 }}>
                <View style={{ flex: 1 }}>
                  <Input
                    label={t('Start_Option', index + 1)}
                    value={option.text}
                    onChangeText={(text) =>
                      setOptions((now) => now.map((item) => (item.id === option.id ? { ...item, text } : item)))
                    }
                    maxLength={300}
                    placeholder={index === 0 ? t('Start_OptionHint') : undefined}
                  />
                </View>
                {options.length > 2 && (
                  <IconButton
                    icon="close"
                    label={t('Start_RemoveOption', index + 1)}
                    onPress={() => setOptions(options.filter((item) => item !== option))}
                  />
                )}
              </View>
            ))}
            {options.length < maxOptions && (
              <Button icon="plus" onPress={() => setOptions(another(''))}>
                {t('Start_AddOption')}
              </Button>
            )}
          </>
        ) : (
          <Input
            label={t('Start_GameName')}
            value={game}
            onChangeText={setGame}
            maxLength={300}
            placeholder={t('Start_GameExample')}
          />
        )}
        {suggestions.length > 0 && (
          <>
            <Txt size="small" bold>
              {t('Start_Suggestions')}
            </Txt>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
              {suggestions.map((item) => (
                <Button key={withUrl(item)} onPress={() => pick(withUrl(item))}>
                  {`${item.label}${item.wanted ? ` · ${item.wanted}` : ''}`}
                </Button>
              ))}
            </View>
          </>
        )}
        <FindTitle
          key={kind}
          kinds={kind === 'choice' ? media : media.slice(0, 1)}
          onPick={(item) => pick(withUrl({ label: item.title, url: item.url }))}
        />
      </Card>
      <Section title={t('Start_Who')}>
        <Segments
          value={audience}
          onChange={(next) => {
            setWho(next);
            setChannel(undefined);
          }}
          options={[
            ...(groups.data ?? []).map((group) => ({ value: group.id, label: group.name })),
            { value: 'everyone', label: t('Start_Everyone') },
            { value: 'chosen', label: t('Start_Chosen') },
          ]}
        />
        {audience === 'chosen' && (
          <>
            <Txt size="small" tone="subtle">
              {t('Start_Private')}
            </Txt>
            <PeoplePicker value={people} onChange={setPeople} max={100} />
          </>
        )}
        {groupId && form?.groupChannel && (
          <Toggle
            label={t('Start_PostIn', `#${form.groupChannel.name}`)}
            value={channel !== ''}
            onChange={(on) => setChannel(on ? undefined : '')}
          />
        )}
        {audience === 'everyone' && form && form.channels.length > 0 && (
          <>
            <Txt size="small" bold>
              {t('Start_Channel')}
            </Txt>
            <Segments
              value={channel ?? ''}
              onChange={setChannel}
              options={[
                { value: '', label: t('Start_NoChannel') },
                ...form.channels.map((item) => ({ value: item.id, label: `#${item.name}` })),
              ]}
            />
          </>
        )}
      </Section>
      <Section title={t('Start_Ends')}>
        <Segments
          value={String(minutes)}
          onChange={(value) => setMinutes(Number(value))}
          options={[
            ...[1, 3, 12].map((hours) => ({ value: String(hours * 60), label: t.count('Start_InHours', hours) })),
            ...[1, 3, 7, 14].map((days) => ({ value: String(days * 1440), label: t.count('Start_InDays', days) })),
          ]}
        />
        {kind === 'choice' && (
          <>
            <Toggle label={t('Start_Several')} value={multiple} onChange={setMultiple} />
            {coins && (
              <Toggle label={t('Start_Coins')} hint={t('Start_CoinsHint')} value={coinVotes} onChange={setCoinVotes} />
            )}
          </>
        )}
      </Section>
      <Button kind="primary" busy={start.isPending} disabled={!ready} onPress={() => start.mutate()}>
        {t('Start_Go')}
      </Button>
    </Screen>
  );
}

/** Finds a title in the game, film and anime catalogs, for its picture and page. */
function FindTitle({ kinds, onPick }: { kinds: [string, TextKey][]; onPick: (item: MediaMatch) => void }) {
  const t = useText();
  const { queries } = useServer();
  const [kind, setKind] = useState(kinds[0]?.[0] ?? 'game');
  const [text, setText] = useState('');
  const search = useDebounced(text.trim());
  const { data, isFetching, isError } = useQuery(queries.media(kind, search));
  return (
    <>
      <Input label={t('Start_Find')} value={text} onChangeText={setText} placeholder={t('Start_FindTitle')} />
      {kinds.length > 1 && text !== '' && (
        <Segments
          value={kind}
          onChange={setKind}
          options={kinds.map(([value, label]) => ({ value, label: t(label) }))}
        />
      )}
      {text !== '' &&
        data?.slice(0, 6).map((item) => (
          <Choice
            key={`${item.url}${item.title}`}
            label={item.title}
            hint={item.year ? String(item.year) : undefined}
            selected={false}
            before={<Picture id={item.title} name={item.title} url={item.imageUrl} size={40} square />}
            onPress={() => {
              onPick(item);
              setText('');
            }}
          />
        ))}
      {search.length > 1 && !isFetching && (isError || data?.length === 0) && (
        <Txt size="small" tone="muted">
          {t(isError ? 'Error_Block' : 'Search_None')}
        </Txt>
      )}
    </>
  );
}
