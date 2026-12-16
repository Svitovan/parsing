import { GoogleSearchProvider, OrganicResult } from '../types.js';
import { normalizeOrganicCandidates } from '../utils/organicResults.js';
import {
  BaseProviderOptions,
  fetchProviderJson,
  PAGE_ONE_RESULT_COUNT,
  ResolvedBaseProviderOptions,
  resolveBaseProviderOptions,
} from './providerUtils.js';

export interface GoogleCseProviderOptions extends BaseProviderOptions {
  cx: string;
}

interface GoogleCseResponse {
  items?: Array<{
    title?: string;
    link?: string;
    displayLink?: string;
    snippet?: string;
  }>;
}

export class GoogleCseProvider implements GoogleSearchProvider {
  readonly name = 'google_cse';
  private readonly config: ResolvedBaseProviderOptions;
  private readonly cx: string;

  constructor(options: GoogleCseProviderOptions) {
    this.config = resolveBaseProviderOptions(options);
    this.cx = options.cx;
  }

  async searchOrganic(query: string): Promise<OrganicResult[]> {
    const endpoint = new URL('https://www.googleapis.com/customsearch/v1');
    endpoint.searchParams.set('key', this.config.apiKey);
    endpoint.searchParams.set('cx', this.cx);
    endpoint.searchParams.set('q', query);
    endpoint.searchParams.set('num', String(PAGE_ONE_RESULT_COUNT));
    endpoint.searchParams.set('hl', this.config.hl);
    endpoint.searchParams.set('gl', this.config.gl);

    const data = await fetchProviderJson<GoogleCseResponse>(
      endpoint.toString(),
      {},
      'Google Custom Search',
      this.config.fetchFn,
    );

    return normalizeOrganicCandidates(
      (data.items ?? []).map((item) => ({
        title: item.title,
        url: item.link,
        displayUrl: item.displayLink,
        snippet: item.snippet,
      })),
    );
  }
}
