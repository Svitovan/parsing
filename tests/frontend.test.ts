import fs from 'node:fs';
import path from 'node:path';
import * as cheerio from 'cheerio';
import { describe, expect, it } from 'vitest';

describe('public/index.html requirements', () => {
  it('contains exactly one <input> element for the keyword query', () => {
    const html = fs.readFileSync(path.resolve(process.cwd(), 'public/index.html'), 'utf-8');
    const $ = cheerio.load(html);

    const inputs = $('input');
    expect(inputs).toHaveLength(1);
    expect(inputs.first().attr('id')).toBe('query-input');
    expect(inputs.first().attr('type')).toBe('text');
  });
});
