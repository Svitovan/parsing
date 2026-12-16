import { GoogleSearchProvider, OrganicResult } from '../types.js';
import { normalizeOrganicCandidates } from '../utils/organicResults.js';
import {
  BaseProviderOptions,
  fetchProviderJson,
  PAGE_ONE_RESULT_COUNT,
  ResolvedBaseProviderOptions,
  resolveBaseProviderOptions,
} from './providerUtils.js';

export type SerperProviderOptions = BaseProviderOptions;

interface SerperResponseBody {
  organic?: Array<{
    title?: string;
    link?: string;
    snippet?: string;
  }>;
}

export class SerperProvider implements GoogleSearchProvider {
  readonly name = 'serper';
  private readonly config: ResolvedBaseProviderOptions;

  constructor(options: SerperProviderOptions) {
    this.config = resolveBaseProviderOptions(options);
  }

  async searchOrganic(query: string): Promise<OrganicResult[]> {
    const data = await fetchProviderJson<SerperResponseBody>(
      'https://google.serper.dev/search',
      {
        method: 'POST',
        headers: {
          'X-API-KEY': this.config.apiKey,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          q: query,
          hl: this.config.hl,
          gl: this.config.gl,
          num: PAGE_ONE_RESULT_COUNT,
        }),
      },
      'Serper.dev',
      this.config.fetchFn,
    );

    return normalizeOrganicCandidates(
      (data.organic ?? []).map((item) => ({
        title: item.title,
        url: item.link,
        snippet: item.snippet,
      })),
    );
  }
}
