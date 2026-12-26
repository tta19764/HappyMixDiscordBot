import { useQuery } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { type MemberCard, type MemberProfilePage, removeMemberPicture } from '@/api/generated';
import { groupImage } from '@/groups/rules';
import { parts } from '@/people/card';
import { behindWords } from '@/people/layout';
import { useChange } from '../changes';
import { RiotNotice } from '../games/Rank';
import { Badges, NowLines, RankFacts, scoreText } from '../person';
import { useServer, useText } from '../server';
import { BackButton, Button, Confirm, Facts, Loaded, Picture, Screen, Section, Segments, Txt } from '../ui';
import { Activity } from './Activity';
import { Birthday } from './Birthday';
import { CardHead } from './CardHead';
import { MyGames } from './MyGames';
import { MyWatchlist } from './MyWatchlist';
import { ShareSheet } from './ShareSheet';

const tabs = { about: 'Prof_About', watchlist: 'Prof_Watchlist' } as const;
type Tab = keyof typeof tabs;

/** Someone's page. One's own has more: the watch list, activity and what can be changed. */
export function Profile({ id, tab: asked }: { id: string; tab?: string }) {
  const t = useText();
  const { queries } = useServer();
  const card = useQuery(queries.card(id));
  const profile = useQuery(queries.profile(id));
  const [tab, setTab] = useState<Tab>(asked === 'watchlist' ? 'watchlist' : 'about');
  return (
    <Screen onRefresh={() => Promise.all([card.refetch(), profile.refetch()])}>
      <BackButton to="/people" />
      <Loaded query={card}>
        {(data) => (
          <>
            <Head card={data} />
            <Loaded query={profile}>
              {(page) => (
                <>
                  {page.mine && (
                    <Segments
                      value={tab}
                      onChange={setTab}
                      options={(Object.keys(tabs) as Tab[]).map((value) => ({ value, label: t(tabs[value]) }))}
                    />
                  )}
                  {page.mine && tab === 'watchlist' ? (
                    <MyWatchlist mine={page.mine} groups={data.groups} />
                  ) : (
                    <About card={data} profile={page} />
                  )}
                </>
              )}
            </Loaded>
          </>
        )}
      </Loaded>
    </Screen>
  );
}

function Head({ card }: { card: MemberCard }) {
  const t = useText();
  const { server } = useServer();
  const [sharing, setSharing] = useState(false);
  const hidden = parts.filter((part) => card.mine?.hidden.includes(part));
  return (
    <CardHead card={card} shape="wide">
      <Badges card={card} roles={12} />
      {hidden.length > 0 && (
        <Txt size="small" tone={behindWords(card, 'wide') ? 'text' : 'subtle'}>
          {t('Prof_Hidden', hidden.map((part) => t(`Card_${part}`).toLocaleLowerCase()).join(', '))}
        </Txt>
      )}
      {card.mine && (
        <Button icon="pencil" onPress={() => router.push('/edit-profile')}>
          {t('Prof_Edit')}
        </Button>
      )}
      {card.mine && (
        <Button icon="share" onPress={() => setSharing(true)}>
          {t('Share_Button')}
        </Button>
      )}
      {sharing && <ShareSheet card={card} close={() => setSharing(false)} />}
      {!card.mine && server.administrator && (card.pictureAt || card.banner) && <RemovePicture card={card} />}
    </CardHead>
  );
}

/** An administrator takes away a picture that doesn't belong here. */
function RemovePicture({ card }: { card: MemberCard }) {
  const t = useText();
  const { server, person } = useServer();
  const [open, setOpen] = useState(false);
  const remove = useChange({
    parts: [['cards'], ['members', 'all']],
    send: () => removeMemberPicture({ path: { guildId: server.id, memberId: card.userId }, throwOnError: true }),
    done: () => t('Card_PictureRemoved'),
    after: () => setOpen(false),
  });
  return (
    <>
      <Button icon="close" onPress={() => setOpen(true)}>
        {t('Card_RemovePicture')}
      </Button>
      <Confirm
        open={open}
        close={() => setOpen(false)}
        title={t('Card_RemovePictureAsk', person(card.userId).name)}
        body={t('Card_RemovePictureHint')}
        action={t('Card_RemovePicture')}
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </>
  );
}

function About({ card, profile }: { card: MemberCard; profile: MemberProfilePage }) {
  const t = useText();
  const { server, format } = useServer();
  const now = card.free || card.game || card.voice;
  const ranks = card.dota || card.cs2 || card.lol;
  const { birthday, rankings, mine } = profile;
  return (
    <>
      {mine && <Activity />}
      {now && (
        <Section title={t('Prof_Now')}>
          <NowLines card={card} />
        </Section>
      )}
      <Birthday profile={profile} />
      {mine && <MyGames mine={mine} />}
      {ranks && (
        <Section title={t('Prof_Ranks')}>
          <RankFacts card={card} />
          {card.lol?.tier && <RiotNotice />}
        </Section>
      )}
      {rankings.length > 0 && (
        <Section title={t('Lb_Title')}>
          {rankings.map(({ kind, week, allTime }) => (
            <View key={kind} style={{ gap: 6 }}>
              <Txt bold>{t(`Prof_Board_${kind}`)}</Txt>
              <Facts
                facts={[
                  [t('Prof_Week'), week && `#${week.place} · ${scoreText(t, format, kind, week.score, week.matches)}`],
                  [
                    t('Act_Period_all'),
                    allTime && `#${allTime.place} · ${scoreText(t, format, kind, allTime.score, allTime.matches)}`,
                  ],
                ]}
              />
            </View>
          ))}
        </Section>
      )}
      {card.groups.length > 0 && (
        <Section title={t(card.mine ? 'Card_MyGroups' : 'Card_Together')}>
          {card.groups.map((group) => (
            <Pressable
              key={group.id}
              accessibilityRole="link"
              onPress={() => router.push({ pathname: '/group/[id]', params: { id: group.id } })}
              style={{ flexDirection: 'row', gap: 12, alignItems: 'center', minHeight: 48 }}
            >
              <Picture id={group.id} name={group.name} url={groupImage(server.id, group)} square />
              <Txt style={{ flex: 1 }}>{group.name}</Txt>
            </Pressable>
          ))}
        </Section>
      )}
      {!mine && !now && !birthday && !ranks && rankings.length === 0 && card.groups.length === 0 && (
        <Txt tone="muted">{t('Card_Quiet')}</Txt>
      )}
    </>
  );
}
