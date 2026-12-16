import { ExportFormat, SearchResponse, ValidationError } from './types.js';
import { normalizeOrganicCandidates } from './utils/organicResults.js';

export const MAX_QUERY_LENGTH = 200;

export interface ParsedExportRequest {
  format: ExportFormat;
  payload: SearchResponse;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function resolveFetchedAt(rawFetchedAt: unknown): string {
  if (typeof rawFetchedAt === 'string') {
    const trimmed = rawFetchedAt.trim();
    if (trimmed && !Number.isNaN(Date.parse(trimmed))) {
      return trimmed;
    }
  }
  return new Date().toISOString();
}

export function parseQueryParam(rawQuery: unknown): string {
  if (typeof rawQuery !== 'string') {
    throw new ValidationError('Missing keyword phrase (parameter q).');
  }
  const trimmed = rawQuery.trim();
  if (!trimmed) {
    throw new ValidationError('Keyword phrase must not be empty.');
  }
  if (trimmed.length > MAX_QUERY_LENGTH) {
    throw new ValidationError(`Keyword phrase must not exceed ${MAX_QUERY_LENGTH} characters.`);
  }
  return trimmed;
}

export function parseFormatParam(rawFormat: unknown): ExportFormat {
  if (rawFormat === undefined || rawFormat === null || rawFormat === '') {
    return 'json';
  }
  if (rawFormat === 'json' || rawFormat === 'csv') {
    return rawFormat;
  }
  throw new ValidationError('Unsupported export format. Allowed values are "json" or "csv".');
}

export function parseDownloadFlag(rawDownload: unknown): boolean {
  return rawDownload === '1' || rawDownload === 'true';
}

export function parseExportPayload(body: unknown): ParsedExportRequest {
  if (!isRecord(body)) {
    throw new ValidationError('Invalid export request body.');
  }

  const format = parseFormatParam(body.format);
  const data = body.data;

  if (!isRecord(data) || typeof data.query !== 'string' || !Array.isArray(data.results)) {
    throw new ValidationError('Invalid export data structure.');
  }

  const normalizedResults = normalizeOrganicCandidates(data.results);

  return {
    format,
    payload: {
      query: parseQueryParam(data.query),
      fetchedAt: resolveFetchedAt(data.fetchedAt),
      totalResults: normalizedResults.length,
      results: normalizedResults,
    },
  };
}
