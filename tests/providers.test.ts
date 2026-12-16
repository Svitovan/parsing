import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { CachedSearchProvider } from '../src/providers/cachedSearchProvider.js';
import { GoogleCseProvider } from '../src/providers/googleCseProvider.js';
import { fetchProviderResponse } from '../src/providers/providerUtils.js';
import { createSearchProviderFromEnv } from '../src/providers/searchProvider.js';
import { SerpApiProvider } from '../src/providers/serpApiProvider.js';
import { SerperProvider } from '../src/providers/serperProvider.js';
import {
  ConfigurationError,
  GoogleBlockedError,
  GoogleSearchProvider,
  UpstreamFetchError,
} from '../src/types.js';

const fixtureHtml = fs.readFileSync(
  path.resolve(process.cwd(), 'tests/fixtures/google-serp-sample.html'),
  'utf-8',
);

describe('SerperProvider', () => {
  it('sends POST request and extracts strictly organic results', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          ads: [{ title: 'Paid Ad', link: 'https://ads.example.com' }],
          peopleAlsoAsk: [{ question: 'What is TypeScript?' }],
          organic: [
            {
              title: 'TypeScript Handbook',
              link: 'https://www.typescriptlang.org/docs/',
              snippet: 'Official TypeScript documentation.',
            },
            {
              title: 'Duplicate Link',
              link: 'https://www.typescriptlang.org/docs/',
              snippet: 'Should be deduplicated.',
            },
            {
              title: 'MDN Web Docs',
              link: 'https://developer.mozilla.org/en-US/',
              snippet: 'Resources for developers, by developers.',
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const provider = new SerperProvider({ apiKey: 'test-key', fetchFn: mockFetch });
    const results = await provider.searchOrganic('typescript');

    expect(mockFetch).toHaveBeenCalledWith(
      'https://google.serper.dev/search',
      expect.objectContaining({
        method: 'POST',
        headers: {
          'X-API-KEY': 'test-key',
          'Content-Type': 'application/json',
        },
      }),
    );

    expect(results).toEqual([
      {
        position: 1,
        title: 'TypeScript Handbook',
        url: 'https://www.typescriptlang.org/docs/',
        displayUrl: 'www.typescriptlang.org',
        snippet: 'Official TypeScript documentation.',
      },
      {
        position: 2,
        title: 'MDN Web Docs',
        url: 'https://developer.mozilla.org/en-US/',
        displayUrl: 'developer.mozilla.org',
        snippet: 'Resources for developers, by developers.',
      },
    ]);
  });

  it('maps HTTP 401 to ConfigurationError and HTTP 429 to GoogleBlockedError', async () => {
    const unauthorizedFetch = vi.fn().mockResolvedValue(new Response('Unauthorized', { status: 401 }));
    const serperUnauthorized = new SerperProvider({ apiKey: 'bad', fetchFn: unauthorizedFetch });
    await expect(serperUnauthorized.searchOrganic('test')).rejects.toThrow(ConfigurationError);

    const rateLimitedFetch = vi.fn().mockResolvedValue(new Response('Too Many Requests', { status: 429 }));
    const serperLimited = new SerperProvider({ apiKey: 'ok', fetchFn: rateLimitedFetch });
    await expect(serperLimited.searchOrganic('test')).rejects.toThrow(GoogleBlockedError);
  });

  it('throws UpstreamFetchError when upstream returns invalid JSON', async () => {
    const brokenJsonFetch = vi.fn().mockResolvedValue(new Response('<html>502</html>', { status: 200 }));
    const serper = new SerperProvider({ apiKey: 'ok', fetchFn: brokenJsonFetch });
    await expect(serper.searchOrganic('test')).rejects.toThrow(UpstreamFetchError);
  });
});

describe('SerpApiProvider', () => {
  it('parses organic_results in JSON mode', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          organic_results: [
            {
              title: 'Web Development',
              link: 'https://example.com/web-dev',
              displayed_link: 'https://example.com › web-dev',
              snippet: 'Modern web applications.',
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const provider = new SerpApiProvider({ apiKey: 'serp-key', mode: 'json', fetchFn: mockFetch });
    const results = await provider.searchOrganic('web development');

    expect(results).toEqual([
      {
        position: 1,
        title: 'Web Development',
        url: 'https://example.com/web-dev',
        displayUrl: 'https://example.com › web-dev',
        snippet: 'Modern web applications.',
      },
    ]);
  });

  it('parses raw Google HTML through parseGoogleSerpHtml when mode=html', async () => {
    const mockFetch = vi.fn().mockResolvedValue(new Response(fixtureHtml, { status: 200 }));
    const provider = new SerpApiProvider({ apiKey: 'serp-key', mode: 'html', fetchFn: mockFetch });

    const results = await provider.searchOrganic('web development');

    const calledUrl = mockFetch.mock.calls[0][0] as string;
    expect(calledUrl).toContain('output=html');
    expect(results).toHaveLength(3);
    expect(results[0].title).toBe('Web Application Development | Example.com');
  });

  it('throws UpstreamFetchError when SerpAPI JSON contains an error field', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ error: 'Invalid API key' }), { status: 200 }),
    );
    const provider = new SerpApiProvider({ apiKey: 'bad', fetchFn: mockFetch });
    await expect(provider.searchOrganic('test')).rejects.toThrow(UpstreamFetchError);
  });
});

describe('GoogleCseProvider', () => {
  it('fetches and normalizes Google Custom Search items', async () => {
    const mockFetch = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          items: [
            {
              title: 'Google CSE Result',
              link: 'https://example.org/page',
              displayLink: 'example.org',
              snippet: 'Snippet from CSE.',
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const provider = new GoogleCseProvider({
      apiKey: 'cse-key',
      cx: 'cx-123',
      fetchFn: mockFetch,
    });
    const results = await provider.searchOrganic('test');

    expect(results).toEqual([
      {
        position: 1,
        title: 'Google CSE Result',
        url: 'https://example.org/page',
        displayUrl: 'example.org',
        snippet: 'Snippet from CSE.',
      },
    ]);
  });
});

describe('createSearchProviderFromEnv', () => {
  it('auto-detects configured provider or respects explicit SEARCH_PROVIDER', () => {
    expect(createSearchProviderFromEnv({ SERPER_API_KEY: 'k1' }).name).toBe('serper');
    expect(createSearchProviderFromEnv({ SERPAPI_API_KEY: 'k2' }).name).toBe('serpapi');
    expect(
      createSearchProviderFromEnv({ GOOGLE_CSE_API_KEY: 'k3', GOOGLE_CSE_CX: 'cx1' }).name,
    ).toBe('google_cse');
    expect(
      createSearchProviderFromEnv({
        SEARCH_PROVIDER: 'serpapi',
        SERPER_API_KEY: 'k1',
        SERPAPI_API_KEY: 'k2',
      }).name,
    ).toBe('serpapi');
  });

  it('throws ConfigurationError when no provider is configured or explicit provider is invalid', () => {
    expect(() => createSearchProviderFromEnv({})).toThrow(ConfigurationError);
    expect(() => createSearchProviderFromEnv({ SEARCH_PROVIDER: 'unknown' })).toThrow(
      ConfigurationError,
    );
    expect(() => createSearchProviderFromEnv({ SEARCH_PROVIDER: 'serper' })).toThrow(
      ConfigurationError,
    );
  });
});

describe('fetchProviderResponse', () => {
  it('throws UpstreamFetchError on request timeout', async () => {
    const timeoutError = new Error('The operation timed out');
    timeoutError.name = 'TimeoutError';
    const slowFetch = vi.fn().mockRejectedValue(timeoutError);

    await expect(
      fetchProviderResponse('https://example.com', {}, 'TestAPI', slowFetch, 50),
    ).rejects.toThrow(UpstreamFetchError);
  });
});

describe('CachedSearchProvider', () => {
  it('caches repeated queries within TTL and refreshes after expiration', async () => {
    let now = 1_000;
    const inner: GoogleSearchProvider = {
      name: 'mock',
      searchOrganic: vi.fn().mockResolvedValue([
        {
          position: 1,
          title: 'Cached Result',
          url: 'https://example.com',
          displayUrl: 'example.com',
          snippet: 'Snippet',
        },
      ]),
    };

    const cached = new CachedSearchProvider(inner, {
      ttlMs: 5_000,
      maxEntries: 2,
      nowFn: () => now,
    });

    expect(cached.name).toBe('mock');

    await cached.searchOrganic('TypeScript');
    await cached.searchOrganic('  typescript  ');
    expect(inner.searchOrganic).toHaveBeenCalledTimes(1);

    now += 6_000;
    await cached.searchOrganic('TypeScript');
    expect(inner.searchOrganic).toHaveBeenCalledTimes(2);
  });

  it('evicts oldest entry when maxEntries is reached', async () => {
    const inner: GoogleSearchProvider = {
      name: 'mock',
      searchOrganic: vi.fn().mockResolvedValue([]),
    };

    const cached = new CachedSearchProvider(inner, { ttlMs: 10_000, maxEntries: 2 });

    await cached.searchOrganic('q1');
    await cached.searchOrganic('q2');
    await cached.searchOrganic('q3');
    await cached.searchOrganic('q1');

    expect(inner.searchOrganic).toHaveBeenCalledTimes(4);
  });

  it('deduplicates concurrent in-flight requests and protects cached items from mutation', async () => {
    let resolveFetch!: (value: Array<{
      position: number;
      title: string;
      url: string;
      displayUrl: string;
      snippet: string;
    }>) => void;

    const inner: GoogleSearchProvider = {
      name: 'mock',
      searchOrganic: vi.fn().mockImplementation(
        () =>
          new Promise((resolve) => {
            resolveFetch = resolve;
          }),
      ),
    };

    const cached = new CachedSearchProvider(inner, { ttlMs: 10_000, maxEntries: 5 });

    const p1 = cached.searchOrganic('TypeScript   Docs');
    const p2 = cached.searchOrganic('typescript docs');

    resolveFetch([
      {
        position: 1,
        title: 'Original Title',
        url: 'https://example.com',
        displayUrl: 'example.com',
        snippet: 'Original',
      },
    ]);

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(inner.searchOrganic).toHaveBeenCalledTimes(1);

    r1[0].title = 'Mutated';
    expect(r2[0].title).toBe('Original Title');

    const r3 = await cached.searchOrganic('typescript docs');
    expect(r3[0].title).toBe('Original Title');
  });

  it('prunes expired entries before evicting live entries at capacity', async () => {
    let now = 1_000;
    const inner: GoogleSearchProvider = {
      name: 'mock',
      searchOrganic: vi.fn().mockResolvedValue([]),
    };

    const cached = new CachedSearchProvider(inner, {
      ttlMs: 5_000,
      maxEntries: 2,
      nowFn: () => now,
    });

    await cached.searchOrganic('q1');
    now += 4_000;
    await cached.searchOrganic('q2');
    now += 2_000; // q1 expired, q2 still valid
    await cached.searchOrganic('q3');
    await cached.searchOrganic('q2');

    expect(inner.searchOrganic).toHaveBeenCalledTimes(3);
  });
});
