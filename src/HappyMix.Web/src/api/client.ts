import type { ProblemDetails } from './generated';
import { client } from './generated/client.gen';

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

let csrfToken = '';
export const setCsrfToken = (token: string) => {
  csrfToken = token;
};

client.setConfig({ baseUrl: '', throwOnError: true });

client.interceptors.request.use((request) => {
  if (request.method !== 'GET') request.headers.set('RequestVerificationToken', csrfToken);
  // The language of messages follows the page, even while the cookie is being changed.
  request.headers.set('Accept-Language', document.documentElement.lang);
  return request;
});

client.interceptors.error.use((error, response) => {
  if (response?.status === 401) signIn();
  return new ApiError(
    response?.status ?? 0,
    typeof error === 'object' && error ? (error as ProblemDetails) : undefined,
  );
});

/** The sign-in ended: sign in again and come back to this page. */
function signIn() {
  location.assign(`/login?returnUrl=${encodeURIComponent(location.pathname + location.search)}`);
}
