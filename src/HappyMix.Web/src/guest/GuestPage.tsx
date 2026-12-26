import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '@/api/client';
import type { SharedProfilePage } from '@/api/generated';
import { getSharedProfile } from '@/api/generated';
import { Avatar } from '@/components/Avatar';
import { RiotNotice } from '@/components/GameRank';
import { Button, buttonClass, Card } from '@/components/ui';
import { YoursStrip } from '@/home/YoursStrip';
import { useText } from '@/lib/useText';
import { Places, ranksOf } from '@/people/Places';
import { ProfileHead } from '@/people/ProfileHead';
import { GuestProvider } from '@/shell/ServerContext';

type Answer = SharedProfilePage | 'gone' | 'failed' | undefined;

/** Someone's shared profile, for anyone who has its link. */
export function GuestPage({ token }: { token: string }) {
  const [answer, setAnswer] = useState<Answer>();
  const load = useCallback(async () => {
    setAnswer(undefined);
    try {
      setAnswer((await getSharedProfile({ path: { token }, throwOnError: true })).data);
    } catch (error) {
      setAnswer(error instanceof ApiError && error.status === 404 ? 'gone' : 'failed');
    }
  }, [token]);
  useEffect(() => void load(), [load]);
  if (!answer)
    return (
      <div className="grid min-h-dvh place-items-center">
        <span className="spinner late size-10" />
      </div>
    );
  if (typeof answer === 'string') return <Nothing gone={answer === 'gone'} retry={load} />;
  return (
    <GuestProvider name={answer.server} people={[answer.person]}>
      <Shared page={answer} />
    </GuestProvider>
  );
}

function Nothing({ gone, retry }: { gone: boolean; retry: () => void }) {
  const t = useText();
  return (
    <main className="grid min-h-dvh place-content-center justify-items-center gap-3 px-6 text-center">
      <img src="/happymix.svg" alt="HappyMix" className="mb-2 size-12" />
      <h1 className="text-heading font-semibold">{t(gone ? 'Guest_Gone' : 'Guest_Failed')}</h1>
      {gone ? (
        <p className="text-text-muted">{t('Guest_GoneHint')}</p>
      ) : (
        <Button onClick={retry}>{t('Guest_Reload')}</Button>
      )}
    </main>
  );
}

function Shared({ page }: { page: SharedProfilePage }) {
  const t = useText();
  const { card, picture, rankings, memberPage, server, serverIconUrl } = page;
  const ranks = ranksOf(card);
  return (
    <div className="mx-auto flex min-h-dvh max-w-4xl flex-col px-4 py-4 md:py-8">
      <header className="mb-4 flex min-h-11 items-center gap-3">
        <Avatar id={server} name={server} url={serverIconUrl} className="size-9 rounded-control" />
        <p className="min-w-0 flex-1 truncate font-medium">{t('Guest_On', server)}</p>
        {memberPage && (
          <a href={memberPage} className={buttonClass()}>
            {t('Guest_Member')}
          </a>
        )}
      </header>
      <main className="page-in space-y-4">
        <Card className="overflow-hidden">
          <ProfileHead card={card} picture={picture ? { src: picture, place: card.place } : null} />
        </Card>
        {(ranks.dota || ranks.cs2 || ranks.lol) && <YoursStrip data={ranks} label="Prof_Ranks" still />}
        <Places rankings={rankings} />
        {ranks.lol?.tier && <RiotNotice />}
      </main>
      <footer className="mt-auto flex items-center gap-2 pt-8 text-caption text-text-subtle">
        <img src="/happymix.svg" alt="HappyMix" className="size-5" />
        {t('Guest_Foot')}
      </footer>
    </div>
  );
}
