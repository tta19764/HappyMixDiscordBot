import type { PushResult } from './push';

/** Notifications are for phones only; the browser build is for a quick look. */
export const canPush = false;
export const turnOnPush = async (): Promise<PushResult> => 'failed';
export const turnOffPush = async () => {};
export const usePush = () => {};
