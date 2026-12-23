import { useState } from 'react';
import type { SteamItem } from '@/api/generated';
import { useText } from '@/lib/useText';
import { Segments } from '@/plan/parts';
import { ItemPicture } from './parts';

const views = ['picture', 'light', 'full'] as const;
type View = (typeof views)[number];
const labels = { picture: 'Inv_ViewPicture', light: 'Inv_ViewLight', full: 'Inv_ViewFull' } as const;

/** Steam's picture, or this very item in 3D. SteamAnalyst's viewer loads only when it's chosen: each time counts as a view. */
export function SkinView({ item, viewerUrl }: { item: SteamItem; viewerUrl: string | null }) {
  const t = useText();
  const [view, setView] = useState<View>('picture');
  return (
    <div className="space-y-2">
      {view === 'picture' || !viewerUrl ? (
        <ItemPicture
          // Steam draws its pictures in any size.
          item={{ ...item, imageUrl: item.imageUrl?.replace(/\/\d+fx\d+f$/, '/512fx512f') ?? null }}
          className="aspect-4/3 w-full rounded-card"
        />
      ) : (
        <iframe
          key={view}
          src={view === 'light' ? `${viewerUrl}&bg=transparent&ui=min&autorotate=1` : viewerUrl}
          title={t('Inv_ViewTitle', item.name)}
          allow="fullscreen"
          // The key works only for the site's own address, so the viewer has to see it, but no more than that.
          referrerPolicy="origin"
          className="aspect-4/3 w-full rounded-card border border-border [color-scheme:normal]"
        />
      )}
      {viewerUrl && (
        <Segments
          label={t('Inv_View')}
          value={view}
          onChange={setView}
          options={views.map((value) => ({ value, label: t(labels[value]) }))}
        />
      )}
      {view !== 'picture' && viewerUrl && (
        <p className="text-small text-text-muted">{t(view === 'full' ? 'Inv_ViewFullHint' : 'Inv_ViewLightHint')}</p>
      )}
    </div>
  );
}
