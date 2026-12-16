import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import {
  ConfigurationError,
  GoogleBlockedError,
  GoogleSearchProvider,
  OrganicResult,
  SearchResponse,
} from '../src/types.js';

const sampleResults: OrganicResult[] = [
  {
    position: 1,
    title: 'Web Application Development | Example.com',
    url: 'https://www.example.com/web-dev',
    displayUrl: 'https://www.example.com › web-dev',
    snippet: 'Modern web apps, e-commerce, and information systems in TypeScript.',
  },
  {
    position: 2,
    title: 'Web Development Course for Beginners',
    url: 'https://academy.example.org/course?topic=ts',
    displayUrl: 'https://academy.example.org › course',
    snippet: 'Complete step-by-step guide to HTML, CSS, and JavaScript.',
  },
  {
    position: 3,
    title: 'Google Workspace – Collaboration Tools',
    url: 'https://workspace.google.com/',
    displayUrl: 'https://workspace.google.com',
    snippet: 'Cloud tools for team collaboration, email, and documents.',
  },
];

function createMockProvider(results: OrganicResult[] = sampleResults): GoogleSearchProvider {
  return {
    name: 'mock',
    searchOrganic: vi.fn().mockResolvedValue(results),
  };
}

describe('Express API', () => {
  it('GET /health returns ok with active provider name', async () => {
    const app = createApp(createMockProvider());
    const res = await request(app).get('/health');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok', provider: 'mock' });
  });

  it('GET /api/search validates missing or empty query and unsupported format', async () => {
    const app = createApp(createMockProvider());

    const missingRes = await request(app).get('/api/search');
    expect(missingRes.status).toBe(400);

    const emptyRes = await request(app).get('/api/search?q=%20%20');
    expect(emptyRes.status).toBe(400);

    const badFormatRes = await request(app).get('/api/search?q=test&format=xml');
    expect(badFormatRes.status).toBe(400);
  });

  it('GET /api/search returns structured JSON organic results', async () => {
    const provider = createMockProvider();
    const app = createApp(provider);

    const res = await request(app).get('/api/search?q=web+development');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
    expect(provider.searchOrganic).toHaveBeenCalledWith('web development');

    const body = res.body as SearchResponse;
    expect(body.query).toBe('web development');
    expect(body.totalResults).toBe(3);
    expect(body.results).toHaveLength(3);
    expect(body.results[0].position).toBe(1);
  });

  it('GET /api/search with format=csv&download=1 returns downloadable CSV attachment', async () => {
    const app = createApp(createMockProvider());

    const res = await request(app).get('/api/search?q=web+development&format=csv&download=1');

    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/csv');
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="google-organic-web-development.csv"',
    );
    expect(res.text).toContain('Web Application Development | Example.com');
  });

  it('POST /api/export exports already fetched results without calling provider again', async () => {
    const provider = createMockProvider();
    const app = createApp(provider);

    const payload: SearchResponse = {
      query: 'sample query',
      fetchedAt: '2026-12-13T15:00:00.000Z',
      totalResults: 1,
      results: [
        {
          position: 1,
          title: 'Test',
          url: 'https://example.com',
          displayUrl: 'example.com',
          snippet: 'Sample',
        },
      ],
    };

    const res = await request(app)
      .post('/api/export')
      .send({ data: payload, format: 'json' });

    expect(res.status).toBe(200);
    expect(res.headers['content-disposition']).toBe(
      'attachment; filename="google-organic-sample-query.json"',
    );
    expect(provider.searchOrganic).not.toHaveBeenCalled();
  });

  it('POST /api/export normalizes and filters invalid entries from results', async () => {
    const app = createApp(createMockProvider());

    const res = await request(app)
      .post('/api/export')
      .send({
        format: 'json',
        data: {
          query: 'filter-test',
          results: [
            { title: 'Valid', url: 'https://example.com', snippet: 'Ok' },
            { title: 'Invalid URL', url: 'javascript:alert(1)' },
            { title: '', url: 'https://empty-title.com' },
          ],
        },
      });

    expect(res.status).toBe(200);
    const parsed = JSON.parse(res.text) as SearchResponse;
    expect(parsed.totalResults).toBe(1);
    expect(parsed.results[0]).toMatchObject({
      position: 1,
      title: 'Valid',
      url: 'https://example.com/',
      displayUrl: 'example.com',
      snippet: 'Ok',
    });
  });

  it('POST /api/export safely ignores non-object or non-string entries in results', async () => {
    const app = createApp(createMockProvider());

    const res = await request(app)
      .post('/api/export')
      .send({
        format: 'json',
        data: {
          query: 'resilience-test',
          results: [null, 42, { title: 123, url: 'https://bad-title.com' }, { title: 'Ok', url: 'https://valid.example.com' }],
        },
      });

    expect(res.status).toBe(200);
    const parsed = JSON.parse(res.text) as SearchResponse;
    expect(parsed.totalResults).toBe(1);
    expect(parsed.results[0].url).toBe('https://valid.example.com/');
  });

  it('returns HTTP 400 on malformed JSON request body', async () => {
    const app = createApp(createMockProvider());

    const res = await request(app)
      .post('/api/export')
      .set('Content-Type', 'application/json')
      .send('{"broken":');

    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Invalid JSON request body.' });
  });

  it('maps GoogleBlockedError to HTTP 429 and ConfigurationError to HTTP 503', async () => {
    const blockedProvider: GoogleSearchProvider = {
      name: 'blocked',
      searchOrganic: vi.fn().mockRejectedValue(new GoogleBlockedError('Rate limited')),
    };
    const blockedApp = createApp(blockedProvider);

    const blockedRes = await request(blockedApp).get('/api/search?q=test');
    expect(blockedRes.status).toBe(429);
    expect(blockedRes.body).toEqual({ error: 'Rate limited' });

    const unconfiguredApp = createApp(() => {
      throw new ConfigurationError('Missing API key');
    });
    const healthRes = await request(unconfiguredApp).get('/health');
    expect(healthRes.status).toBe(200);
    expect(healthRes.body).toEqual({ status: 'ok', provider: null });

    const searchRes = await request(unconfiguredApp).get('/api/search?q=test');
    expect(searchRes.status).toBe(503);
    expect(searchRes.body).toEqual({ error: 'Missing API key' });
  });
});
