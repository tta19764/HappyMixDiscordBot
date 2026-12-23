import type { ProblemDetails } from '@/api/generated';
import { client } from '@/api/generated/client.gen';

/** The reason the server gave, already in the reader's language, when there is one. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string | undefined;

  constructor(status: number, problem?: ProblemDetails & { code?: string }) {
    super(problem?.detail ?? '');
    this.status = status;
    this.code = problem?.code;
  }
}

const connection = { token: '', language: 'en', onSignedOut: () => {} };

/** Where the app talks to and as whom. */
export function connect(site: string, token: string) {
  connection.token = token;
  client.setConfig({ baseUrl: site });
}
export const setApiLanguage = (language: string) => {
  connection.language = language;
};
export const onSignedOut = (action: () => void) => {
  connection.onSignedOut = action;
};

export const headers = (): Record<string, string> => ({
  'Accept-Language': connection.language,
  ...(connection.token ? { Authorization: `Bearer ${connection.token}` } : {}),
});

client.setConfig({
  throwOnError: true,
  // The phone's fetch doesn't take every Request object, so it gets the parts.
  fetch: async (input) => {
    const request = input as Request;
    const sent: Record<string, string> = headers();
    request.headers.forEach((value, name) => {
      sent[name] = value;
    });
    const plain = request.method === 'GET' || request.method === 'HEAD';
    return fetch(request.url, {
      method: request.method,
      headers: sent,
      body: plain ? undefined : (await request.text()) || undefined,
      signal: request.signal,
      // The token says who it is; a cookie never should.
      credentials: 'omit',
    });
  },
});

client.interceptors.error.use((error, response) => {
  if (response?.status === 401 && connection.token) connection.onSignedOut();
  return new ApiError(
    response?.status ?? 0,
    typeof error === 'object' && error && !(error instanceof Error) ? (error as ProblemDetails) : undefined,
  );
});
