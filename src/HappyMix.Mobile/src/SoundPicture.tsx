import { useServer } from './server';
import { useColors } from './theme';
import { Icon, Picture, Txt } from './ui';

/** A server's own emoji is written as <:name:id>, or <a:name:id> when it moves. */
const emojiId = (text: string) => text.match(/^<a?:\w+:(\d+)>$/)?.[1];

export function Emoji({ text, size = 28 }: { text: string; size?: number }) {
  const custom = emojiId(text);
  return custom ? (
    <Picture id={text} name="?" url={`https://cdn.discordapp.com/emojis/${custom}.webp?size=48`} size={size} square />
  ) : (
    <Txt style={{ fontSize: size * 0.8, lineHeight: size * 1.1 }}>{text}</Txt>
  );
}

/** A sound's picture, emoji or the usual icon. */
export function SoundPicture({
  sound,
  size = 32,
}: {
  sound: { id: string; name: string; hasPicture?: boolean; emoji?: string | null };
  size?: number;
}) {
  const colors = useColors();
  const { server } = useServer();
  if (sound.hasPicture)
    return (
      <Picture
        id={sound.id}
        name={sound.name}
        url={`/api/v1/servers/${server.id}/soundpad/sounds/${sound.id}/picture`}
        size={size}
        square
      />
    );
  return sound.emoji ? <Emoji text={sound.emoji} size={size} /> : <Icon name="sound" color={colors.subtle} />;
}
