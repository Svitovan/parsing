import { ExportFormat, SearchResponse } from '../types.js';

const CSV_HEADERS = [
  'position',
  'title',
  'url',
  'displayUrl',
  'snippet',
  'query',
  'fetchedAt',
] as const;

const CONTENT_TYPES: Record<ExportFormat, string> = {
  json: 'application/json; charset=utf-8',
  csv: 'text/csv; charset=utf-8',
};

function escapeCsvCell(value: string | number): string {
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function getExportContentType(format: ExportFormat): string {
  return CONTENT_TYPES[format];
}

export function formatAsJson(response: SearchResponse): string {
  return JSON.stringify(response, null, 2);
}

export function formatAsCsv(response: SearchResponse): string {
  const header = CSV_HEADERS.join(',');
  const rows = response.results.map((item) =>
    [
      escapeCsvCell(item.position),
      escapeCsvCell(item.title),
      escapeCsvCell(item.url),
      escapeCsvCell(item.displayUrl),
      escapeCsvCell(item.snippet),
      escapeCsvCell(response.query),
      escapeCsvCell(response.fetchedAt),
    ].join(','),
  );

  // UTF-8 BOM ensures Excel opens Unicode characters properly.
  return `\uFEFF${[header, ...rows].join('\r\n')}\r\n`;
}

export function formatSearchResponse(response: SearchResponse, format: ExportFormat): string {
  return format === 'csv' ? formatAsCsv(response) : formatAsJson(response);
}

export function buildDownloadFilename(query: string, format: ExportFormat): string {
  const slug = query
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);

  return `google-organic-${slug || 'search'}.${format}`;
}
