import * as cheerio from 'cheerio';
import { OrganicResult, GoogleBlockedError } from '../types.js';
import {
  cleanText,
  normalizeOrganicCandidates,
  parseHttpUrl,
  RawOrganicCandidate,
} from '../utils/organicResults.js';

type CheerioSelection = ReturnType<cheerio.CheerioAPI>;

const EXCLUDED_ANCESTOR_SELECTORS = [
  '#tads',
  '#tadsb',
  '[data-text-ad]',
  '[data-ad-slot]',
  '.commercial-unit-desktop-top',
  '.pla-unit',
  '.related-question-pair',
  '[data-initq]',
  '[jsname="yEVEwb"]',
  '#rhs',
  '.kp-blk',
  '.osrp-blk',
  'g-section-with-header',
  'g-scrolling-carousel',
  '[data-carousel]',
  '.VkpGBb',
  '[data-local-attribute]',
  '[data-mcpr]',
].join(', ');

const CARD_CONTAINER_SELECTOR = 'div.g, div.MjjYud, div[data-hveid], div[data-snf]';

const AD_BADGE_PATTERN = /^(Sponzorováno|Sponsored|Reklama|Ad)$/i;

const SNIPPET_SELECTORS = [
  'div[data-sncf="1"]',
  'div[data-sncf]',
  'div.VwiC3b',
  'span.aCOpRe',
  'div[style*="-webkit-line-clamp"]',
];

const BLOCKED_GOOGLE_PATHS = new Set([
  '/search',
  '/sorry',
  '/sorry/index',
  '/preferences',
  '/advanced_search',
  '/imgres',
]);

const BLOCKED_GOOGLE_HOSTS = new Set([
  'accounts.google.com',
  'policies.google.com',
  'webcache.googleusercontent.com',
]);

const GOOGLE_HOST_PATTERN = /(^|\.)google\.([a-z]{2,3}|co\.[a-z]{2}|com\.[a-z]{2})$/;

function isGoogleHost(hostname: string): boolean {
  return GOOGLE_HOST_PATTERN.test(hostname);
}

function resolveGoogleRedirect(rawHref: string): string | null {
  if (rawHref.startsWith('/url?')) {
    try {
      const parsedRedirect = new URL(rawHref, 'https://www.google.com');
      return parsedRedirect.searchParams.get('q') ?? parsedRedirect.searchParams.get('url');
    } catch {
      return null;
    }
  }
  if (rawHref.startsWith('/')) {
    return null;
  }
  return rawHref;
}

function extractTargetUrl(rawHref: string | undefined): string | null {
  if (!rawHref) return null;
  const trimmed = rawHref.trim();
  if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('javascript:')) {
    return null;
  }

  const resolvedHref = resolveGoogleRedirect(trimmed);
  const parsed = parseHttpUrl(resolvedHref);
  if (!parsed) return null;

  const hostname = parsed.hostname.toLowerCase();
  if (BLOCKED_GOOGLE_HOSTS.has(hostname)) {
    return null;
  }

  if (isGoogleHost(hostname) && BLOCKED_GOOGLE_PATHS.has(parsed.pathname)) {
    return null;
  }

  return parsed.toString();
}

function detectGoogleBlock(html: string, $: cheerio.CheerioAPI): void {
  const lower = html.toLowerCase();
  const hasCaptcha =
    lower.includes('/sorry/index') ||
    lower.includes('g-recaptcha') ||
    $('#captcha-form').length > 0 ||
    lower.includes('unusual traffic from your computer network') ||
    lower.includes('neobvyklý provoz');

  if (hasCaptcha) {
    throw new GoogleBlockedError(
      'Google blocked the automated request with a CAPTCHA (/sorry/). Please try again later.',
    );
  }

  const hasResultsContainer = $('#rso').length > 0 || $('#search').length > 0;
  const requiresJs =
    lower.includes('/httpservice/retry/enablejs') ||
    (lower.includes('enablejs') && !hasResultsContainer);

  if (requiresJs) {
    throw new GoogleBlockedError(
      'Google Search required JavaScript execution and did not return rendered results.',
    );
  }
}

function hasAdBadge(card: CheerioSelection): boolean {
  for (const el of card.find('span, div').toArray()) {
    const directText = cleanText(
      el.children
        .map((child) => (child.type === 'text' && 'data' in child ? String(child.data) : ''))
        .join(' '),
    );
    if (AD_BADGE_PATTERN.test(directText)) {
      return true;
    }
  }
  return false;
}

function extractSnippet(card: CheerioSelection): string {
  for (const selector of SNIPPET_SELECTORS) {
    const candidate = card.find(selector).first();
    if (candidate.length > 0) {
      const text = cleanText(candidate.text());
      if (text) return text;
    }
  }
  return '';
}

function extractDisplayUrl(card: CheerioSelection): string {
  return cleanText(card.find('cite').first().text());
}

/**
 * Parses rendered Google Search HTML and returns strictly 1st-page organic results.
 */
export function parseGoogleSerpHtml(html: string): OrganicResult[] {
  if (!html || !html.trim()) {
    return [];
  }

  const $ = cheerio.load(html);
  detectGoogleBlock(html, $);

  const searchRoot = $('#rso').length > 0 ? $('#rso') : $('#search');
  if (searchRoot.length === 0) {
    return [];
  }

  const candidates: RawOrganicCandidate[] = [];

  searchRoot.find('a:has(h3)').each((_, anchorEl) => {
    const anchor = $(anchorEl);

    if (anchor.closest(EXCLUDED_ANCESTOR_SELECTORS).length > 0) {
      return;
    }

    const title = cleanText(anchor.find('h3').first().text());
    if (!title) {
      return;
    }

    const url = extractTargetUrl(anchor.attr('href'));
    if (!url) {
      return;
    }

    const card = anchor.closest(CARD_CONTAINER_SELECTOR);
    if (card.length > 0 && hasAdBadge(card)) {
      return;
    }

    candidates.push({
      title,
      url,
      displayUrl: card.length > 0 ? extractDisplayUrl(card) : '',
      snippet: card.length > 0 ? extractSnippet(card) : '',
    });
  });

  return normalizeOrganicCandidates(candidates);
}
