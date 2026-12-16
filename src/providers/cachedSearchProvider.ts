import { GoogleSearchProvider, OrganicResult } from '../types.js';
import { cleanText } from '../utils/organicResults.js';

export const DEFAULT_CACHE_TTL_MS = 5 * 60 * 1000;
export const DEFAULT_CACHE_MAX_ENTRIES = 100;

interface CacheEntry {
  expiresAt: number;
  results: OrganicResult[];
}

export interface CachedSearchProviderOptions {
  ttlMs?: number;
  maxEntries?: number;
  nowFn?: () => number;
}

function cloneResults(results: readonly OrganicResult[]): OrganicResult[] {
  return results.map((item) => ({ ...item }));
}

export class CachedSearchProvider implements GoogleSearchProvider {
  private readonly cache = new Map<string, CacheEntry>();
  private readonly inFlight = new Map<string, Promise<OrganicResult[]>>();
  private readonly ttlMs: number;
  private readonly maxEntries: number;
  private readonly nowFn: () => number;

  constructor(
    private readonly inner: GoogleSearchProvider,
    options: CachedSearchProviderOptions = {},
  ) {
    this.ttlMs = options.ttlMs ?? DEFAULT_CACHE_TTL_MS;
    this.maxEntries = options.maxEntries ?? DEFAULT_CACHE_MAX_ENTRIES;
    this.nowFn = options.nowFn ?? Date.now;
  }

  get name(): string {
    return this.inner.name;
  }

  private pruneExpired(now: number): void {
    for (const [key, entry] of this.cache) {
      if (entry.expiresAt <= now) {
        this.cache.delete(key);
      }
    }
  }

  private storeEntry(key: string, results: OrganicResult[]): void {
    const now = this.nowFn();
    if (this.cache.size >= this.maxEntries) {
      this.pruneExpired(now);
    }

    if (this.cache.size >= this.maxEntries && !this.cache.has(key)) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey !== undefined) {
        this.cache.delete(oldestKey);
      }
    }

    this.cache.set(key, {
      expiresAt: now + this.ttlMs,
      results: cloneResults(results),
    });
  }

  async searchOrganic(query: string): Promise<OrganicResult[]> {
    if (this.ttlMs <= 0 || this.maxEntries <= 0) {
      return this.inner.searchOrganic(query);
    }

    const key = cleanText(query).toLowerCase();
    const now = this.nowFn();
    const existing = this.cache.get(key);

    if (existing && existing.expiresAt > now) {
      return cloneResults(existing.results);
    }

    if (existing) {
      this.cache.delete(key);
    }

    const pending = this.inFlight.get(key);
    if (pending) {
      return cloneResults(await pending);
    }

    const fetchPromise = this.inner.searchOrganic(query).then((results) => {
      this.storeEntry(key, results);
      return results;
    });

    this.inFlight.set(key, fetchPromise);
    try {
      return cloneResults(await fetchPromise);
    } finally {
      this.inFlight.delete(key);
    }
  }
}
