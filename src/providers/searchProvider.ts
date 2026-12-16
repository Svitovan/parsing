import { ConfigurationError, GoogleSearchProvider } from '../types.js';
import { CachedSearchProvider, DEFAULT_CACHE_TTL_MS } from './cachedSearchProvider.js';
import { GoogleCseProvider } from './googleCseProvider.js';
import { DEFAULT_GL, DEFAULT_HL } from './providerUtils.js';
import { SerpApiMode, SerpApiProvider } from './serpApiProvider.js';
import { SerperProvider } from './serperProvider.js';

export type ProviderKind = 'serper' | 'serpapi' | 'google_cse';

interface LocaleConfig {
  hl: string;
  gl: string;
}

interface ProviderDefinition {
  isConfigured: (env: NodeJS.ProcessEnv) => boolean;
  create: (env: NodeJS.ProcessEnv, locale: LocaleConfig) => GoogleSearchProvider;
}

const PROVIDER_ORDER: readonly ProviderKind[] = ['serper', 'serpapi', 'google_cse'];

function getEnvValue(env: NodeJS.ProcessEnv, key: string): string | undefined {
  const value = env[key]?.trim();
  return value || undefined;
}

function parseSerpApiMode(rawMode: string | undefined): SerpApiMode {
  return rawMode?.trim().toLowerCase() === 'html' ? 'html' : 'json';
}

function parseCacheTtlMs(rawTtl: string | undefined): number {
  if (!rawTtl?.trim()) return DEFAULT_CACHE_TTL_MS;
  const parsed = Number(rawTtl);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : DEFAULT_CACHE_TTL_MS;
}

const PROVIDER_REGISTRY: Record<ProviderKind, ProviderDefinition> = {
  serper: {
    isConfigured: (env) => Boolean(getEnvValue(env, 'SERPER_API_KEY')),
    create: (env, locale) => {
      const apiKey = getEnvValue(env, 'SERPER_API_KEY');
      if (!apiKey) {
        throw new ConfigurationError('Missing environment variable SERPER_API_KEY for Serper.dev.');
      }
      return new SerperProvider({ apiKey, ...locale });
    },
  },
  serpapi: {
    isConfigured: (env) => Boolean(getEnvValue(env, 'SERPAPI_API_KEY')),
    create: (env, locale) => {
      const apiKey = getEnvValue(env, 'SERPAPI_API_KEY');
      if (!apiKey) {
        throw new ConfigurationError('Missing environment variable SERPAPI_API_KEY for SerpAPI.');
      }
      return new SerpApiProvider({
        apiKey,
        ...locale,
        mode: parseSerpApiMode(env.SERPAPI_MODE),
      });
    },
  },
  google_cse: {
    isConfigured: (env) =>
      Boolean(getEnvValue(env, 'GOOGLE_CSE_API_KEY') && getEnvValue(env, 'GOOGLE_CSE_CX')),
    create: (env, locale) => {
      const apiKey = getEnvValue(env, 'GOOGLE_CSE_API_KEY');
      const cx = getEnvValue(env, 'GOOGLE_CSE_CX');
      if (!apiKey || !cx) {
        throw new ConfigurationError(
          'Missing environment variables GOOGLE_CSE_API_KEY or GOOGLE_CSE_CX for Google Custom Search.',
        );
      }
      return new GoogleCseProvider({ apiKey, cx, ...locale });
    },
  },
};

function isProviderKind(value: string): value is ProviderKind {
  return Object.prototype.hasOwnProperty.call(PROVIDER_REGISTRY, value);
}

function resolveProviderKind(env: NodeJS.ProcessEnv): ProviderKind {
  const explicit = getEnvValue(env, 'SEARCH_PROVIDER')?.toLowerCase();
  if (explicit) {
    if (!isProviderKind(explicit)) {
      throw new ConfigurationError(
        `Unknown SEARCH_PROVIDER "${explicit}". Allowed values: ${PROVIDER_ORDER.join(', ')}.`,
      );
    }
    return explicit;
  }

  const detected = PROVIDER_ORDER.find((kind) => PROVIDER_REGISTRY[kind].isConfigured(env));
  if (!detected) {
    throw new ConfigurationError(
      'No search provider configured. Set SERPER_API_KEY, SERPAPI_API_KEY, or GOOGLE_CSE_API_KEY + GOOGLE_CSE_CX in .env.',
    );
  }
  return detected;
}

export function createSearchProviderFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): GoogleSearchProvider {
  const kind = resolveProviderKind(env);
  const locale: LocaleConfig = {
    hl: getEnvValue(env, 'GOOGLE_HL') ?? DEFAULT_HL,
    gl: getEnvValue(env, 'GOOGLE_GL') ?? DEFAULT_GL,
  };

  const baseProvider = PROVIDER_REGISTRY[kind].create(env, locale);

  return new CachedSearchProvider(baseProvider, {
    ttlMs: parseCacheTtlMs(env.CACHE_TTL_MS),
  });
}
