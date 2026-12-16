import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseGoogleSerpHtml } from '../src/parser/googleSerpParser.js';
import { GoogleBlockedError } from '../src/types.js';

const fixtureHtml = fs.readFileSync(
  path.resolve(process.cwd(), 'tests/fixtures/google-serp-sample.html'),
  'utf-8',
);

describe('parseGoogleSerpHtml', () => {
  it('extracts strictly 1st-page organic results and excludes ads, PAA, carousels, duplicates, and internal Google links', () => {
    const results = parseGoogleSerpHtml(fixtureHtml);

    expect(results).toHaveLength(3);
    expect(results).toEqual([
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
    ]);
  });

  it('returns an empty array for empty HTML or page without results', () => {
    expect(parseGoogleSerpHtml('')).toEqual([]);
    expect(parseGoogleSerpHtml('<html><body><div id="search"></div></body></html>')).toEqual([]);
  });

  it('throws GoogleBlockedError when Google returns a CAPTCHA /sorry/ page', () => {
    const captchaHtml = `
      <html><body>
        <form id="captcha-form" action="/sorry/index">
          <div class="g-recaptcha"></div>
        </form>
      </body></html>
    `;
    expect(() => parseGoogleSerpHtml(captchaHtml)).toThrow(GoogleBlockedError);
  });

  it('throws GoogleBlockedError when Google returns an unrendered enablejs gate', () => {
    const enableJsHtml = `
      <html><body>
        <noscript>Please click <a href="/httpservice/retry/enablejs?sei=123">here</a></noscript>
      </body></html>
    `;
    expect(() => parseGoogleSerpHtml(enableJsHtml)).toThrow(GoogleBlockedError);
  });

  it('excludes internal Google links across regional domains', () => {
    const html = `
      <html><body><div id="rso">
        <div class="g"><a href="https://www.google.co.uk/search?q=foo"><h3>UK Internal</h3></a></div>
        <div class="g"><a href="https://www.google.de/preferences"><h3>DE Prefs</h3></a></div>
        <div class="g"><a href="https://example.com/ok"><h3>Organic OK</h3></a></div>
      </div></body></html>
    `;
    const results = parseGoogleSerpHtml(html);
    expect(results).toHaveLength(1);
    expect(results[0].url).toBe('https://example.com/ok');
  });
});
