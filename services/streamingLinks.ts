import { normalizeSearchText, PROVIDER_ALIASES } from '@/supabase/functions/_shared/catalogMetadata';
import type { MediaKind } from '@/types/media';
import { fetchWithTimeout } from '@/utils/http';

export type StreamingTitleTarget = {
  id?: string;
  title: string;
  originalTitle?: string;
  year?: number;
  kind?: MediaKind;
  homepage?: string | null;
};

const JUSTWATCH_GRAPHQL_URL = 'https://apis.justwatch.com/graphql';
const JUSTWATCH_TIMEOUT_MS = 3500;
const STREAMING_LINKS_TTL_MS = 1000 * 60 * 30;
const MAX_CACHE_ENTRIES = 250;

const SAFE_APPLE_SHOW_ID_REGEX = /^umc\.cmc\.[a-zA-Z0-9]+$/;
const TMDB_ID_REGEX = /^tmdb-(movie|tv)-(\d+)$/;

const PROVIDER_ALLOWED_HOSTS: Record<string, readonly string[]> = {
  Netflix: ['netflix.com'],
  'Disney+': ['disneyplus.com'],
  Max: ['max.com', 'hbomax.com'],
  'Prime Video': ['primevideo.com', 'amazon.com', 'amazon.com.br'],
  'Apple TV+': ['tv.apple.com'],
  Globoplay: ['globoplay.globo.com'],
  Crunchyroll: ['crunchyroll.com'],
};

const AFFILIATE_REDIRECT_HOSTS = ['pxf.io', 'justwatch.com'];

const DETAIL_PATH_PATTERNS = [
  /\/title\//i,
  /\/browse\/entity-/i,
  /\/detail(?:\/|\?|$)/i,
  /\/series\//i,
  /\/show\//i,
  /\/movie\//i,
  /\/t\//i,
];

const PLAYBACK_PATH_PATTERNS = [/\/watch(?:\/|\?|$)/i, /\/play\//i, /\/episode\//i];

type JustWatchOffer = {
  monetizationType?: string | null;
  standardWebURL?: string | null;
  package?: {
    clearName?: string | null;
  } | null;
};

type JustWatchNode = {
  objectType?: string | null;
  content?: {
    title?: string | null;
    originalReleaseYear?: number | null;
    externalIds?: {
      tmdbId?: string | null;
    } | null;
  } | null;
  offers?: JustWatchOffer[] | null;
};

type JustWatchResponse = {
  data?: {
    popularTitles?: {
      edges?: ({ node?: JustWatchNode | null } | null)[] | null;
    } | null;
  } | null;
};

type CacheEntry = {
  links: Record<string, string>;
  expiresAt: number;
};

const linksCache = new Map<string, CacheEntry>();
const inFlightRequests = new Map<string, Promise<Record<string, string>>>();

const JUSTWATCH_QUERY = `query GetStreamingLinks($searchQuery: String!, $objectTypes: [ObjectType!]) {
  popularTitles(
    country: BR
    first: 8
    filter: { searchQuery: $searchQuery, objectTypes: $objectTypes }
  ) {
    edges {
      node {
        objectType
        content(country: BR, language: "pt") {
          title
          originalReleaseYear
          externalIds {
            tmdbId
          }
        }
        offers(country: BR, platform: WEB) {
          monetizationType
          standardWebURL
          package {
            clearName
          }
        }
      }
    }
  }
}`;

function matchCanonicalProvider(rawProviderName: string): string | null {
  const normalizedRaw = normalizeSearchText(rawProviderName);
  for (const [canonicalName, aliases] of Object.entries(PROVIDER_ALIASES)) {
    if (aliases.some((alias) => normalizeSearchText(alias) === normalizedRaw)) {
      return canonicalName;
    }
  }
  return null;
}

function hostMatchesList(hostname: string, allowedHosts: readonly string[]): boolean {
  const lower = hostname.toLowerCase();
  return allowedHosts.some((allowed) => lower === allowed || lower.endsWith(`.${allowed}`));
}

export function isAllowedStreamingHost(urlString: string, providerName: string): boolean {
  const allowedHosts = PROVIDER_ALLOWED_HOSTS[providerName];
  if (!allowedHosts) return false;
  try {
    const parsed = new URL(urlString);
    return parsed.protocol === 'https:' && hostMatchesList(parsed.hostname, allowedHosts);
  } catch {
    return false;
  }
}

export function normalizeStreamingOfferUrl(rawUrl: string, providerName: string): string | null {
  let candidate = rawUrl.trim();
  if (!candidate) return null;

  try {
    let parsed = new URL(candidate);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return null;

    if (hostMatchesList(parsed.hostname, AFFILIATE_REDIRECT_HOSTS)) {
      const unwrapped = parsed.searchParams.get('u') ?? parsed.searchParams.get('r');
      if (!unwrapped) return null;
      parsed = new URL(unwrapped);
    }

    if (parsed.protocol === 'http:') {
      parsed.protocol = 'https:';
    }
    if (parsed.protocol !== 'https:') return null;

    const allowedHosts = PROVIDER_ALLOWED_HOSTS[providerName];
    if (!allowedHosts || !hostMatchesList(parsed.hostname, allowedHosts)) {
      return null;
    }

    if (providerName === 'Apple TV+' && /\/episode\//i.test(parsed.pathname)) {
      const showId = parsed.searchParams.get('showId');
      if (showId && SAFE_APPLE_SHOW_ID_REGEX.test(showId)) {
        return `https://tv.apple.com/br/show/${showId}`;
      }
    }

    candidate = parsed.toString();
    return candidate;
  } catch {
    return null;
  }
}

function scoreOffer(url: string, monetizationType: string | null | undefined): number {
  let score = 0;
  switch (monetizationType) {
    case 'FLATRATE':
      score += 40;
      break;
    case 'FREE':
      score += 30;
      break;
    case 'ADS':
      score += 20;
      break;
    default:
      score += 5;
      break;
  }

  if (DETAIL_PATH_PATTERNS.some((pattern) => pattern.test(url))) {
    score += 25;
  } else if (PLAYBACK_PATH_PATTERNS.some((pattern) => pattern.test(url))) {
    score -= 10;
  }

  return score;
}

function parseTmdbTarget(target: StreamingTitleTarget): {
  tmdbId: string | null;
  objectType: 'MOVIE' | 'SHOW' | null;
} {
  if (target.id) {
    const match = TMDB_ID_REGEX.exec(target.id);
    if (match) {
      return {
        tmdbId: match[2],
        objectType: match[1] === 'movie' ? 'MOVIE' : 'SHOW',
      };
    }
  }

  if (target.kind === 'Filme') {
    return { tmdbId: null, objectType: 'MOVIE' };
  }
  if (target.kind === 'Série' || target.kind === 'Anime') {
    return { tmdbId: null, objectType: 'SHOW' };
  }
  return { tmdbId: null, objectType: null };
}

function pickMatchingNode(nodes: JustWatchNode[], target: StreamingTitleTarget): JustWatchNode | null {
  const { tmdbId, objectType } = parseTmdbTarget(target);

  if (tmdbId) {
    const exactTmdbMatch = nodes.find(
      (node) =>
        node.content?.externalIds?.tmdbId === tmdbId &&
        (!objectType || !node.objectType || node.objectType === objectType),
    );
    if (exactTmdbMatch) return exactTmdbMatch;
  }

  const normalizedTargets = new Set(
    [target.title, target.originalTitle]
      .filter((value): value is string => Boolean(value?.trim()))
      .map(normalizeSearchText),
  );
  if (normalizedTargets.size === 0) return null;

  let bestNode: JustWatchNode | null = null;
  let bestScore = 0;

  for (const node of nodes) {
    if (objectType && node.objectType && node.objectType !== objectType) continue;
    const nodeTitle = node.content?.title ? normalizeSearchText(node.content.title) : '';
    if (!nodeTitle) continue;

    let score = 0;
    if (normalizedTargets.has(nodeTitle)) {
      score += 60;
    } else if (
      Array.from(normalizedTargets).some(
        (candidate) => candidate.length >= 4 && (nodeTitle.includes(candidate) || candidate.includes(nodeTitle)),
      )
    ) {
      score += 25;
    } else {
      continue;
    }

    const releaseYear = node.content?.originalReleaseYear;
    if (typeof target.year === 'number' && typeof releaseYear === 'number') {
      const yearDiff = Math.abs(releaseYear - target.year);
      if (yearDiff === 0) score += 30;
      else if (yearDiff === 1) score += 15;
      else if (yearDiff > 2) score -= 40;
    }

    if (score > bestScore) {
      bestScore = score;
      bestNode = node;
    }
  }

  return bestScore >= 50 ? bestNode : null;
}

function extractProviderLinksFromNode(node: JustWatchNode): Record<string, string> {
  const bestByProvider = new Map<string, { url: string; score: number }>();

  for (const offer of node.offers ?? []) {
    const rawProvider = offer.package?.clearName;
    const rawUrl = offer.standardWebURL;
    if (!rawProvider || !rawUrl) continue;

    const canonicalProvider = matchCanonicalProvider(rawProvider);
    if (!canonicalProvider) continue;

    const normalizedUrl = normalizeStreamingOfferUrl(rawUrl, canonicalProvider);
    if (!normalizedUrl) continue;

    const score = scoreOffer(normalizedUrl, offer.monetizationType);
    const current = bestByProvider.get(canonicalProvider);
    if (!current || score > current.score) {
      bestByProvider.set(canonicalProvider, { url: normalizedUrl, score });
    }
  }

  const links: Record<string, string> = {};
  for (const [provider, entry] of bestByProvider.entries()) {
    links[provider] = entry.url;
  }
  return links;
}

function applyHomepageFallback(
  links: Record<string, string>,
  homepage: string | null | undefined,
): Record<string, string> {
  if (!homepage?.trim()) return links;
  for (const providerName of Object.keys(PROVIDER_ALLOWED_HOSTS)) {
    if (links[providerName]) continue;
    const normalized = normalizeStreamingOfferUrl(homepage, providerName);
    if (normalized) {
      links[providerName] = normalized;
    }
  }
  return links;
}

async function queryJustWatchNodes(
  searchQuery: string,
  objectType: 'MOVIE' | 'SHOW' | null,
): Promise<JustWatchNode[]> {
  const response = await fetchWithTimeout(
    JUSTWATCH_GRAPHQL_URL,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        query: JUSTWATCH_QUERY,
        variables: {
          searchQuery,
          objectTypes: objectType ? [objectType] : ['MOVIE', 'SHOW'],
        },
      }),
    },
    JUSTWATCH_TIMEOUT_MS,
  );

  if (!response.ok) return [];
  const payload = (await response.json()) as JustWatchResponse;
  const edges = payload.data?.popularTitles?.edges ?? [];
  return edges
    .map((edge) => edge?.node)
    .filter((node): node is JustWatchNode => Boolean(node));
}

function getCacheKey(target: StreamingTitleTarget): string {
  if (target.id?.trim()) return target.id.trim();
  return `${normalizeSearchText(target.title)}::${target.year ?? ''}::${target.kind ?? ''}`;
}

function readValidCache(cacheKey: string): Record<string, string> | null {
  const entry = linksCache.get(cacheKey);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    linksCache.delete(cacheKey);
    return null;
  }
  return entry.links;
}

function writeCache(cacheKey: string, links: Record<string, string>): void {
  if (linksCache.size >= MAX_CACHE_ENTRIES) {
    const oldestKey = linksCache.keys().next().value;
    if (oldestKey) linksCache.delete(oldestKey);
  }
  linksCache.set(cacheKey, {
    links,
    expiresAt: Date.now() + STREAMING_LINKS_TTL_MS,
  });
}

async function fetchStreamingLinksMap(target: StreamingTitleTarget): Promise<Record<string, string>> {
  const { objectType } = parseTmdbTarget(target);
  const queries: string[] = [];
  const primaryQuery = target.title.trim();
  const originalQuery = target.originalTitle?.trim() ?? '';

  if (primaryQuery) queries.push(primaryQuery);
  if (originalQuery && normalizeSearchText(originalQuery) !== normalizeSearchText(primaryQuery)) {
    queries.push(originalQuery);
  }

  let links: Record<string, string> = {};
  for (const searchQuery of queries) {
    try {
      const nodes = await queryJustWatchNodes(searchQuery, objectType);
      const matched = pickMatchingNode(nodes, target);
      if (matched) {
        links = extractProviderLinksFromNode(matched);
        if (Object.keys(links).length > 0) {
          break;
        }
      }
    } catch {
      // Falha de rede/timeout cai no próximo fallback sem bloquear a abertura
    }
  }

  return applyHomepageFallback(links, target.homepage);
}

export function getCachedStreamingPageUrl(
  providerName: string,
  target?: StreamingTitleTarget,
): string | null {
  if (!target) return null;
  const cached = readValidCache(getCacheKey(target));
  if (cached?.[providerName]) {
    return cached[providerName];
  }
  if (target.homepage) {
    return normalizeStreamingOfferUrl(target.homepage, providerName);
  }
  return null;
}

export async function prefetchStreamingPageUrls(
  target: StreamingTitleTarget,
): Promise<Record<string, string>> {
  const cacheKey = getCacheKey(target);
  const cached = readValidCache(cacheKey);
  if (cached) {
    return applyHomepageFallback({ ...cached }, target.homepage);
  }

  const existingPromise = inFlightRequests.get(cacheKey);
  if (existingPromise) {
    const resolved = await existingPromise;
    return applyHomepageFallback({ ...resolved }, target.homepage);
  }

  const promise = fetchStreamingLinksMap(target)
    .then((links) => {
      writeCache(cacheKey, links);
      return links;
    })
    .finally(() => {
      inFlightRequests.delete(cacheKey);
    });

  inFlightRequests.set(cacheKey, promise);
  return promise;
}

export async function resolveStreamingPageUrl(
  providerName: string,
  target?: StreamingTitleTarget,
): Promise<string | null> {
  if (!target) return null;
  const cached = getCachedStreamingPageUrl(providerName, target);
  if (cached) return cached;

  const links = await prefetchStreamingPageUrls(target);
  return links[providerName] ?? null;
}

export function clearStreamingLinksCache(): void {
  linksCache.clear();
  inFlightRequests.clear();
}
