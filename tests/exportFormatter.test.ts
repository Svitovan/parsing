import { describe, expect, it } from 'vitest';
import {
  buildDownloadFilename,
  formatAsCsv,
  formatAsJson,
} from '../src/formatter/exportFormatter.js';
import { SearchResponse } from '../src/types.js';

const sampleResponse: SearchResponse = {
  query: 'web application development',
  fetchedAt: '2026-12-13T15:00:00.000Z',
  totalResults: 2,
  results: [
    {
      position: 1,
      title: 'Custom "Web" Apps, NYC',
      url: 'https://example.com/web-apps',
      displayUrl: 'https://example.com',
      snippet: 'First line\nSecond line with comma, and quotes.',
    },
    {
      position: 2,
      title: 'Simple Result',
      url: 'https://example.org',
      displayUrl: 'example.org',
      snippet: 'No special characters',
    },
  ],
};

describe('exportFormatter', () => {
  it('formats SearchResponse as valid pretty-printed JSON', () => {
    const json = formatAsJson(sampleResponse);
    const parsed = JSON.parse(json) as SearchResponse;

    expect(parsed).toEqual(sampleResponse);
    expect(json).toContain('web application development');
  });

  it('formats SearchResponse as RFC 4180 CSV with UTF-8 BOM and proper escaping', () => {
    const csv = formatAsCsv(sampleResponse);

    expect(csv.startsWith('\uFEFF')).toBe(true);
    const withoutBom = csv.slice(1);
    expect(withoutBom).toContain('position,title,url,displayUrl,snippet,query,fetchedAt');
    expect(withoutBom).toContain('"Custom ""Web"" Apps, NYC"');
    expect(withoutBom).toContain('"First line\nSecond line with comma, and quotes."');
    expect(withoutBom).toContain('2,Simple Result,https://example.org,example.org,No special characters');
  });

  it('builds sanitized download filenames without diacritics or unsafe characters', () => {
    expect(buildDownloadFilename('Web Apps & Café!', 'json')).toBe(
      'google-organic-web-apps-cafe.json',
    );
    expect(buildDownloadFilename('   ', 'csv')).toBe('google-organic-search.csv');
  });
});
