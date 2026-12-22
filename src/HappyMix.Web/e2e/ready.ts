import { expect, type FullConfig, request } from '@playwright/test';
import { people, server } from './helpers';

/** A new sample database takes about a minute to fill, and the server answers before that. The game library comes last. */
export default async function ready(config: FullConfig) {
  const page = await request.newContext({ baseURL: config.projects[0]?.use.baseURL });
  await page.post('/preview/signin', { form: { userId: people.oleh } });
  const filled = async () => {
    const answer = await page.get(`/api/v1/servers/${server}/me/games`);
    return answer.ok() ? (await answer.json()).games.length : 0;
  };
  await expect.poll(filled, { timeout: 240_000, intervals: [1000] }).toBeGreaterThan(10);
  await page.dispose();
}
