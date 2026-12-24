import type { IconName } from '@/components/icons';
import type { TextKey } from '@/lib/textKey';

/** What brought or took coins: its picture and its name. */
export const icons: Record<string, IconName> = {
  activity: 'voice',
  title: 'trophy',
  rent: 'shield',
  penalty: 'close',
  'appeal-refund': 'check',
  look: 'star',
  sound: 'sound',
  vote: 'votes',
  bet: 'trophy',
  'bet-win': 'trophy',
  'bet-refund': 'trophy',
};
export const kinds = {
  activity: 'Coin_Kind_activity',
  title: 'Coin_Kind_title',
  rent: 'Coin_Kind_rent',
  penalty: 'Coin_Kind_penalty',
  'appeal-refund': 'Coin_Kind_appealRefund',
  look: 'Coin_Kind_look',
  sound: 'Coin_Kind_sound',
  vote: 'Coin_Kind_vote',
  bet: 'Coin_Kind_bet',
  'bet-win': 'Coin_Kind_betWin',
  'bet-refund': 'Coin_Kind_betRefund',
} as const satisfies Record<string, TextKey>;
