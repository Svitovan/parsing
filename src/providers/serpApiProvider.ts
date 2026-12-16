import { parseGoogleSerpHtml } from '../parser/googleSerpParser.js';
import { GoogleSearchProvider, OrganicResult, UpstreamFetchError } from '../types.js';
import { normalizeOrganicCandidates } from '../utils/organicResults.js';
import {
  BaseProviderOptions,
  fetchProviderJson,
  fetchProviderResponse,
  PAGE_ONE_RESULT_COUNT,
  ResolvedBaseProviderOptions,
  resolveBaseProviderOptions,
} from './providerUtils.js';

export type SerpApiMode = 'json' | 'html';

export interface SerpApiProviderOptions extends BaseProviderOptions {
  mode?: SerpApiMode;
}

interface SerpApiJsonResponse {
  error?: string;
  organic_results?: Array<{
    title?: string;
    link?: string;
    displayed_link?: string;
    snippet?: string;
  }>;
}

export class SerpApiProvider implements GoogleSearchProvider {
  readonly name = 'serpapi';
  private readonly config: ResolvedBaseProviderOptions;
  private readonly mode: SerpApiMode;

  constructor(options: SerpApiProviderOptions) {
    this.config = resolveBaseProviderOptions(options);
    this.mode = options.mode ?? 'json';
  }

  private buildEndpointUrl(query: string): string {
    const endpoint = new URL(
      this.mode === 'html' ? 'https://serpapi.com/search' : 'https://serpapi.com/search.json',
    );
    endpoint.searchParams.set('engine', 'google');
    endpoint.searchParams.set('q', query);
    endpoint.searchParams.set('hl', this.config.hl);
    endpoint.searchParams.set('gl', this.config.gl);
    endpoint.searchParams.set('num', String(PAGE_ONE_RESULT_COUNT));
    endpoint.searchParams.set('api_key', this.config.apiKey);
    if (this.mode === 'html') {
      endpoint.searchParams.set('output', 'html');
    }
    return endpoint.toString();
  }

  async searchOrganic(query: string): Promise<OrganicResult[]> {
    const endpointUrl = this.buildEndpointUrl(query);

    if (this.mode === 'html') {
      const response = await fetchProviderResponse(
        endpointUrl,
        {},
        'SerpAPI',
        this.config.fetchFn,
      );
      const html = await response.text();
      return parseGoogleSerpHtml(html);
    }

    const data = await fetchProviderJson<SerpApiJsonResponse>(
      endpointUrl,
      {},
      'SerpAPI',
      this.config.fetchFn,
    );
    if (data.error) {
      throw new UpstreamFetchError(`SerpAPI returned an error: ${data.error}`);
    }

    return normalizeOrganicCandidates(
      (data.organic_results ?? []).map((item) => ({
        title: item.title,
        url: item.link,
        displayUrl: item.displayed_link,
        snippet: item.snippet,
      })),
    );
  }
}
