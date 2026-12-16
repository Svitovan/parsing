import { OrganicResult } from '../types.js';

export interface RawOrganicCandidate {
  title?: unknown;
  url?: unknown;
  displayUrl?: unknown;
  snippet?: unknown;
}

export function cleanText(value: unknown): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim() : '';
}

export function parseHttpUrl(rawUrl: unknown): URL | null {
  if (typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extractHostname(rawUrl: string): string {
  try {
    return new URL(rawUrl).hostname;
  } catch {
    return rawUrl;
  }
}

export function normalizeOrganicCandidates(candidates: readonly unknown[]): OrganicResult[] {
  const seenUrls = new Set<string>();
  const results: OrganicResult[] = [];

  for (const rawItem of candidates) {
    if (!rawItem || typeof rawItem !== 'object') continue;
    const item = rawItem as RawOrganicCandidate;

    const title = cleanText(item.title);
    const parsedUrl = parseHttpUrl(item.url);
    if (!title || !parsedUrl) continue;

    const normalizedUrl = parsedUrl.toString();
    if (seenUrls.has(normalizedUrl)) continue;
    seenUrls.add(normalizedUrl);

    results.push({
      position: results.length + 1,
      title,
      url: normalizedUrl,
      displayUrl: cleanText(item.displayUrl) || parsedUrl.hostname,
      snippet: cleanText(item.snippet),
    });
  }

  return results;
}
