import {
  ConfigurationError,
  GoogleBlockedError,
  UpstreamFetchError,
} from '../types.js';

export type FetchLike = typeof fetch;

export const DEFAULT_HL = 'en';
export const DEFAULT_GL = 'us';
export const PAGE_ONE_RESULT_COUNT = 10;
export const DEFAULT_TIMEOUT_MS = 10_000;

export interface BaseProviderOptions {
  apiKey: string;
  hl?: string;
  gl?: string;
  fetchFn?: FetchLike;
}

export interface ResolvedBaseProviderOptions {
  apiKey: string;
  hl: string;
  gl: string;
  fetchFn: FetchLike;
}

export function resolveBaseProviderOptions(
  options: BaseProviderOptions,
): ResolvedBaseProviderOptions {
  return {
    apiKey: options.apiKey,
    hl: options.hl ?? DEFAULT_HL,
    gl: options.gl ?? DEFAULT_GL,
    fetchFn: options.fetchFn ?? fetch,
  };
}

export async function assertProviderResponseOk(
  response: Response,
  providerName: string,
): Promise<void> {
  if (response.ok) return;

  const detail = await response.text().catch(() => '');
  const trimmedDetail = detail.slice(0, 200).trim();

  if (response.status === 401 || response.status === 403) {
    throw new ConfigurationError(
      `Invalid or rejected API key for ${providerName} (HTTP ${response.status}).`,
    );
  }

  if (response.status === 429) {
    throw new GoogleBlockedError(
      `Rate limit exceeded for ${providerName} (HTTP 429). Please try again later.`,
    );
  }

  throw new UpstreamFetchError(
    `Provider ${providerName} error (HTTP ${response.status})${trimmedDetail ? `: ${trimmedDetail}` : '.'}`,
  );
}

export async function fetchProviderResponse(
  url: string,
  init: RequestInit,
  providerName: string,
  fetchFn: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<Response> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      ...init,
      signal: init.signal ?? AbortSignal.timeout(timeoutMs),
    });
  } catch (error) {
    if (error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new UpstreamFetchError(
        `Request timed out (${timeoutMs} ms) while connecting to ${providerName}.`,
      );
    }
    const msg = error instanceof Error ? error.message : 'Network error';
    throw new UpstreamFetchError(`Failed to connect to ${providerName}: ${msg}`);
  }

  await assertProviderResponseOk(response, providerName);
  return response;
}

export async function fetchProviderJson<T>(
  url: string,
  init: RequestInit,
  providerName: string,
  fetchFn: FetchLike = fetch,
  timeoutMs: number = DEFAULT_TIMEOUT_MS,
): Promise<T> {
  const response = await fetchProviderResponse(url, init, providerName, fetchFn, timeoutMs);
  try {
    return (await response.json()) as T;
  } catch {
    throw new UpstreamFetchError(`Provider ${providerName} returned invalid JSON.`);
  }
}
