import { useQuery } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { Pressable, View } from 'react-native';
import type { HomeClip } from '@/api/generated';
import { visit } from '../pictures';
import { useServer, useText } from '../server';
import { useColors } from '../theme';
import { Icon, Txt } from '../ui';
import { Slider } from './Happening';
import { Section } from './Section';

export function ClipsBlock() {
  const { queries } = useServer();
  return (
    <Section<HomeClip[]>
      title="Block_clips"
      link={['Clips_All', '/clips']}
      query={useQuery(queries.homeClips)}
      isEmpty={(data) => data.length === 0}
    >
      {(data) => (
        <Slider>
          {data.map((clip) => (
            <Clip key={clip.id} clip={clip} />
          ))}
        </Slider>
      )}
    </Section>
  );
}

function Clip({ clip }: { clip: HomeClip }) {
  const t = useText();
  const colors = useColors();
  const { person, format } = useServer();
  const { name } = person(clip.authorId);
  const length = clip.lengthSeconds;
  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={t('Clips_Open', clip.game, name)}
      onPress={() => visit(clip.url)}
      style={{
        width: 250,
        borderRadius: 12,
        borderWidth: 1,
        borderColor: colors.border,
        backgroundColor: colors.surface,
        overflow: 'hidden',
      }}
    >
      <View
        style={{
          aspectRatio: 16 / 9,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: colors.surface2,
        }}
      >
        <Icon name="clips" size={28} />
        {clip.imageUrl && (
          <Image
            source={clip.imageUrl}
            style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 }}
            accessible={false}
          />
        )}
      </View>
      <View style={{ padding: 12 }}>
        <Txt bold lines={1}>
          {`${clip.favorite ? '★ ' : ''}${clip.game}`}
        </Txt>
        <Txt size="small" tone="muted" lines={1}>
          {[
            name,
            format.ago(clip.postedAt),
            length !== null && `${Math.floor(length / 60)}:${String(Math.round(length % 60)).padStart(2, '0')}`,
          ]
            .filter(Boolean)
            .join(' · ')}
        </Txt>
      </View>
    </Pressable>
  );
}
