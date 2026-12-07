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
const GLOBOPLAY_JARVIS_URL = 'https://cloud-jarvis.globo.com/graphql';
const KITSU_ANIME_URL = 'https://kitsu.io/api/edge/anime';
const ANILIST_GRAPHQL_URL = 'https://graphql.anilist.co';
const RESOLVER_TIMEOUT_MS = 2500;
const STREAMING_LINKS_TTL_MS = 1000 * 60 * 30;
const MAX_CACHE_ENTRIES = 250;

const SAFE_APPLE_SHOW_ID_REGEX = /^umc\.cmc\.[a-zA-Z0-9]+$/;
const TMDB_ID_REGEX = /^tmdb-(movie|tv)-(\d+)$/;
const UUID_PATTERN = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const GLOBOPLAY_VIDEO_PATH_REGEX = /^\/v\/(\d+)(?:\/|$)/i;
const GLOBOPLAY_DETAIL_PATH_REGEX = /^\/(?:[a-z0-9-]+\/)?(t|vc)\/([a-zA-Z0-9]+)\/?$/i;
const CRUNCHYROLL_SERIES_PATH_REGEX =
  /^\/(?:[a-z]{2}(?:-[a-z]{2})?\/)?series\/([A-Z0-9]+)(?:\/([a-z0-9-]+))?\/?$/i;
const MAX_DETAIL_PATH_REGEX = new RegExp(
  `^\\/(?:[a-z]{2}\\/[a-z]{2}(?:-[a-z]{2})?\\/)?(show|movie|mini-series|standalone)\\/(${UUID_PATTERN})(?:\\/|$)`,
  'i',
);
const MAX_WATCH_PATH_REGEX = new RegExp(`^\\/video\\/watch\\/(${UUID_PATTERN})(?:\\/|$)`, 'i');
const MAX_EPISODE_DETAIL_PATH_REGEX = new RegExp(
  `^\\/[a-z]{2}\\/[a-z]{2}(?:-[a-z]{2})?\\/(show|movie|mini-series|standalone)\\/(${UUID_PATTERN})\\/.*\\/(${UUID_PATTERN})\\/?$`,
  'i',
);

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
  /\/vc\//i,
];

const PLAYBACK_PATH_PATTERNS = [
  /\/watch(?:\/|\?|$)/i,
  /\/play(?:\/|\?|$)/i,
  /\/episode(?:\/|\?|$)/i,
  /\/video(?:\/|\?|$)/i,
  /\/ao-vivo(?:\/|\?|$)/i,
];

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
  auOffers?: JustWatchOffer[] | null;
  gbOffers?: JustWatchOffer[] | null;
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
        auOffers: offers(country: AU, platform: WEB) {
          standardWebURL
          package {
            clearName
          }
        }
        gbOffers: offers(country: GB, platform: WEB) {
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

function unwrapOfferUrl(rawUrl: string, providerName: string): URL | null {
  const candidate = rawUrl.trim();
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

    return parsed;
  } catch {
    return null;
  }
}

export function normalizeStreamingOfferUrl(rawUrl: string, providerName: string): string | null {
  const parsed = unwrapOfferUrl(rawUrl, providerName);
  if (!parsed) return null;

  if (providerName === 'Apple TV+') {
    if (/\/episode(?:\/|$)/i.test(parsed.pathname)) {
      const showId = parsed.searchParams.get('showId');
      if (showId && SAFE_APPLE_SHOW_ID_REGEX.test(showId)) {
        return `https://tv.apple.com/br/show/${showId}`;
      }
      return null;
    }
    parsed.searchParams.delete('playableId');
  }

  if (
    providerName === 'Prime Video' &&
    /^\/watch\/?$/i.test(parsed.pathname) &&
    parsed.searchParams.get('gti')?.trim()
  ) {
    parsed.pathname = '/detail';
    parsed.searchParams.delete('time');
    parsed.searchParams.delete('autoplay');
  }

  if (providerName === 'Max') {
    const maxMatch = MAX_DETAIL_PATH_REGEX.exec(parsed.pathname);
    if (maxMatch) {
      return `https://play.hbomax.com/${maxMatch[1].toLowerCase()}/${maxMatch[2].toLowerCase()}`;
    }
  }

  if (providerName === 'Crunchyroll') {
    const crMatch = CRUNCHYROLL_SERIES_PATH_REGEX.exec(parsed.pathname);
    if (!crMatch) return null;
    const seriesId = crMatch[1].toUpperCase();
    const slug = crMatch[2]?.toLowerCase();
    return `https://www.crunchyroll.com/series/${seriesId}${slug ? `/${slug}` : ''}`;
  }

  if (providerName === 'Globoplay') {
    if (GLOBOPLAY_VIDEO_PATH_REGEX.test(parsed.pathname)) return null;
    if (GLOBOPLAY_DETAIL_PATH_REGEX.test(parsed.pathname)) {
      const pathname = parsed.pathname.endsWith('/') ? parsed.pathname : `${parsed.pathname}/`;
      return `https://globoplay.globo.com${pathname}`;
    }
  }

  if (PLAYBACK_PATH_PATTERNS.some((pattern) => pattern.test(parsed.pathname))) {
    return null;
  }

  return parsed.toString();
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

function scoreTitleMatch(
  candidateTitles: (string | null | undefined)[],
  candidateYear: number | null | undefined,
  target: StreamingTitleTarget,
): number {
  const normalizedTargets = new Set(
    [target.title, target.originalTitle]
      .filter((value): value is string => Boolean(value?.trim()))
      .map(normalizeSearchText),
  );
  if (normalizedTargets.size === 0) return 0;

  const normalizedCandidates = candidateTitles
    .filter((value): value is string => Boolean(value?.trim()))
    .map(normalizeSearchText)
    .filter(Boolean);
  if (normalizedCandidates.length === 0) return 0;

  let score = 0;
  if (normalizedCandidates.some((candidate) => normalizedTargets.has(candidate))) {
    score += 60;
  } else if (
    normalizedCandidates.some((candidate) =>
      Array.from(normalizedTargets).some(
        (targetText) =>
          targetText.length >= 4 &&
          (candidate.includes(targetText) || targetText.includes(candidate)),
      ),
    )
  ) {
    score += 25;
  } else {
    return 0;
  }

  if (typeof target.year === 'number' && typeof candidateYear === 'number') {
    const yearDiff = Math.abs(candidateYear - target.year);
    if (yearDiff === 0) score += 30;
    else if (yearDiff === 1) score += 15;
    else if (yearDiff > 2) score -= 40;
  }

  return score;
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

  let bestNode: JustWatchNode | null = null;
  let bestScore = 0;

  for (const node of nodes) {
    if (objectType && node.objectType && node.objectType !== objectType) continue;
    const score = scoreTitleMatch([node.content?.title], node.content?.originalReleaseYear, target);
    if (score > bestScore) {
      bestScore = score;
      bestNode = node;
    }
  }

  return bestScore >= 50 ? bestNode : null;
}

type ExtractedOffers = {
  links: Record<string, string>;
  globoplayVideoId: string | null;
  needsCrunchyrollSeriesLookup: boolean;
};

function extractOffersFromNode(node: JustWatchNode): ExtractedOffers {
  const bestByProvider = new Map<string, { url: string; score: number }>();
  let globoplayHint: { videoId: string; score: number } | null = null;
  let needsCrunchyrollSeriesLookup = false;
  const maxWatchUuids = new Set<string>();

  for (const offer of node.offers ?? []) {
    const rawProvider = offer.package?.clearName;
    const rawUrl = offer.standardWebURL;
    if (!rawProvider || !rawUrl) continue;

    const canonicalProvider = matchCanonicalProvider(rawProvider);
    if (!canonicalProvider) continue;

    const normalizedUrl = normalizeStreamingOfferUrl(rawUrl, canonicalProvider);
    if (normalizedUrl) {
      const score = scoreOffer(normalizedUrl, offer.monetizationType);
      const current = bestByProvider.get(canonicalProvider);
      if (!current || score > current.score) {
        bestByProvider.set(canonicalProvider, { url: normalizedUrl, score });
      }
      continue;
    }

    const unwrapped = unwrapOfferUrl(rawUrl, canonicalProvider);
    if (!unwrapped) continue;

    if (canonicalProvider === 'Globoplay') {
      const videoMatch = GLOBOPLAY_VIDEO_PATH_REGEX.exec(unwrapped.pathname);
      if (videoMatch) {
        const hintScore = scoreOffer(unwrapped.toString(), offer.monetizationType);
        if (!globoplayHint || hintScore > globoplayHint.score) {
          globoplayHint = { videoId: videoMatch[1], score: hintScore };
        }
      }
    } else if (canonicalProvider === 'Max') {
      const watchMatch = MAX_WATCH_PATH_REGEX.exec(unwrapped.pathname);
      if (watchMatch) {
        maxWatchUuids.add(watchMatch[1].toLowerCase());
      }
    } else if (canonicalProvider === 'Crunchyroll' && /\/watch(?:\/|$)/i.test(unwrapped.pathname)) {
      needsCrunchyrollSeriesLookup = true;
    }
  }

  if (!bestByProvider.has('Max') && maxWatchUuids.size > 0) {
    for (const regionalOffer of [...(node.auOffers ?? []), ...(node.gbOffers ?? [])]) {
      const rawProvider = regionalOffer.package?.clearName;
      const rawUrl = regionalOffer.standardWebURL;
      if (!rawProvider || !rawUrl) continue;
      if (matchCanonicalProvider(rawProvider) !== 'Max') continue;

      const unwrapped = unwrapOfferUrl(rawUrl, 'Max');
      if (!unwrapped) continue;

      const epMatch = MAX_EPISODE_DETAIL_PATH_REGEX.exec(unwrapped.pathname);
      if (epMatch && maxWatchUuids.has(epMatch[3].toLowerCase())) {
        bestByProvider.set('Max', {
          url: `https://play.hbomax.com/${epMatch[1].toLowerCase()}/${epMatch[2].toLowerCase()}`,
          score: 50,
        });
        break;
      }
    }
  }

  const links: Record<string, string> = {};
  for (const [provider, entry] of bestByProvider.entries()) {
    links[provider] = entry.url;
  }

  return {
    links,
    globoplayVideoId: links.Globoplay ? null : (globoplayHint?.videoId ?? null),
    needsCrunchyrollSeriesLookup: links.Crunchyroll ? false : needsCrunchyrollSeriesLookup,
  };
}

async function resolveGloboplayTitleUrlFromVideoId(videoId: string): Promise<string | null> {
  try {
    const response = await fetchWithTimeout(
      GLOBOPLAY_JARVIS_URL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'x-tenant-id': 'globo-play',
          'x-platform-id': 'web',
          'x-device-id': 'desktop',
          'x-client-version': '2026.1.0',
        },
        body: JSON.stringify({
          query: 'query GetGloboplayVideoTitle($id: ID!) { video(id: $id) { title { url } } }',
          variables: { id: videoId },
        }),
      },
      RESOLVER_TIMEOUT_MS,
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as {
      data?: { video?: { title?: { url?: string | null } | null } | null } | null;
    };
    const rawPath = payload.data?.video?.title?.url?.trim();
    if (!rawPath || !rawPath.startsWith('/') || rawPath.startsWith('//')) return null;

    return normalizeStreamingOfferUrl(`https://globoplay.globo.com${rawPath}`, 'Globoplay');
  } catch {
    return null;
  }
}

type KitsuResponse = {
  data?: {
    attributes?: {
      canonicalTitle?: string | null;
      titles?: Record<string, string | null | undefined> | null;
      abbreviatedTitles?: string[] | null;
      startDate?: string | null;
      subtype?: string | null;
    } | null;
    relationships?: {
      streamingLinks?: {
        data?: { id?: string | null }[] | null;
      } | null;
    } | null;
  }[] | null;
  included?: {
    id?: string | null;
    type?: string | null;
    attributes?: { url?: string | null } | null;
  }[] | null;
};

type AniListResponse = {
  data?: {
    Page?: {
      media?: {
        title?: { romaji?: string | null; english?: string | null; native?: string | null } | null;
        synonyms?: string[] | null;
        seasonYear?: number | null;
        startDate?: { year?: number | null } | null;
        format?: string | null;
        externalLinks?: { site?: string | null; url?: string | null }[] | null;
      }[] | null;
    } | null;
  } | null;
};

const ANILIST_CRUNCHYROLL_QUERY = `query ($search: String) {
  Page(perPage: 5) {
    media(search: $search, type: ANIME, sort: [SEARCH_MATCH, POPULARITY_DESC]) {
      title {
        romaji
        english
        native
      }
      synonyms
      seasonYear
      startDate {
        year
      }
      format
      externalLinks {
        site
        url
      }
    }
  }
}`;

function matchesAnimeKind(isMovie: boolean, targetKind?: MediaKind): boolean {
  if (!targetKind) return true;
  if (targetKind === 'Filme') return isMovie;
  if (targetKind === 'Série' || targetKind === 'Anime') return !isMovie;
  return true;
}

async function queryKitsuCrunchyrollSeriesUrl(
  searchQuery: string,
  target: StreamingTitleTarget,
): Promise<string | null> {
  try {
    const url = `${KITSU_ANIME_URL}?filter[text]=${encodeURIComponent(searchQuery)}&page[limit]=5&include=streamingLinks`;
    const response = await fetchWithTimeout(
      url,
      { headers: { Accept: 'application/vnd.api+json' } },
      RESOLVER_TIMEOUT_MS,
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as KitsuResponse;
    const streamingUrlById = new Map<string, string>();
    for (const item of payload.included ?? []) {
      if (item.type === 'streamingLinks' && item.id && item.attributes?.url) {
        streamingUrlById.set(item.id, item.attributes.url);
      }
    }

    let bestUrl: string | null = null;
    let bestScore = 0;

    for (const anime of payload.data ?? []) {
      const attrs = anime.attributes;
      if (!attrs) continue;
      if (!matchesAnimeKind(attrs.subtype === 'movie', target.kind)) continue;

      const yearMatch = /^(\d{4})/.exec(attrs.startDate ?? '');
      const year = yearMatch ? Number(yearMatch[1]) : null;
      const titles = [
        attrs.canonicalTitle,
        attrs.titles?.en,
        attrs.titles?.en_jp,
        attrs.titles?.en_us,
        ...(attrs.abbreviatedTitles ?? []),
      ];
      const score = scoreTitleMatch(titles, year, target);
      if (score < 50 || score <= bestScore) continue;

      for (const ref of anime.relationships?.streamingLinks?.data ?? []) {
        const rawLink = ref.id ? streamingUrlById.get(ref.id) : undefined;
        if (!rawLink) continue;
        const normalized = normalizeStreamingOfferUrl(rawLink, 'Crunchyroll');
        if (normalized) {
          bestScore = score;
          bestUrl = normalized;
          break;
        }
      }
    }

    return bestUrl;
  } catch {
    return null;
  }
}

async function queryAniListCrunchyrollSeriesUrl(
  searchQuery: string,
  target: StreamingTitleTarget,
): Promise<string | null> {
  try {
    const response = await fetchWithTimeout(
      ANILIST_GRAPHQL_URL,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          query: ANILIST_CRUNCHYROLL_QUERY,
          variables: { search: searchQuery },
        }),
      },
      RESOLVER_TIMEOUT_MS,
    );
    if (!response.ok) return null;

    const payload = (await response.json()) as AniListResponse;
    let bestUrl: string | null = null;
    let bestScore = 0;

    for (const media of payload.data?.Page?.media ?? []) {
      if (!matchesAnimeKind(media.format === 'MOVIE', target.kind)) continue;
      const year = media.seasonYear ?? media.startDate?.year ?? null;
      const titles = [
        media.title?.romaji,
        media.title?.english,
        media.title?.native,
        ...(media.synonyms ?? []),
      ];
      const score = scoreTitleMatch(titles, year, target);
      if (score < 50 || score <= bestScore) continue;

      for (const ext of media.externalLinks ?? []) {
        if (!ext.url) continue;
        const normalized = normalizeStreamingOfferUrl(ext.url, 'Crunchyroll');
        if (normalized) {
          bestScore = score;
          bestUrl = normalized;
          break;
        }
      }
    }

    return bestUrl;
  } catch {
    return null;
  }
}

async function resolveCrunchyrollSeriesUrl(target: StreamingTitleTarget): Promise<string | null> {
  const queries: string[] = [];
  const seen = new Set<string>();
  for (const raw of [target.originalTitle, target.title]) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const key = normalizeSearchText(trimmed);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    queries.push(trimmed);
  }

  for (const searchQuery of queries) {
    const [kitsuResult, anilistResult] = await Promise.all([
      queryKitsuCrunchyrollSeriesUrl(searchQuery, target),
      queryAniListCrunchyrollSeriesUrl(searchQuery, target),
    ]);
    const resolved = kitsuResult ?? anilistResult;
    if (resolved) return resolved;
  }

  return null;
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
        const extracted = extractOffersFromNode(matched);
        links = applyHomepageFallback(extracted.links, target.homepage);

        const needGloboplay = !links.Globoplay && extracted.globoplayVideoId !== null;
        const needCrunchyroll = !links.Crunchyroll && extracted.needsCrunchyrollSeriesLookup;

        if (Object.keys(links).length === 0 && !needGloboplay && !needCrunchyroll) {
          continue;
        }

        const [globoplayUrl, crunchyrollUrl] = await Promise.all([
          needGloboplay && extracted.globoplayVideoId
            ? resolveGloboplayTitleUrlFromVideoId(extracted.globoplayVideoId)
            : Promise.resolve(null),
          needCrunchyroll ? resolveCrunchyrollSeriesUrl(target) : Promise.resolve(null),
        ]);

        if (globoplayUrl) links.Globoplay = globoplayUrl;
        if (crunchyrollUrl) links.Crunchyroll = crunchyrollUrl;
        break;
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
