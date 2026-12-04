import { isJsonObject } from '../_shared/http.ts';

export const ALLOWED_ENDPOINT_REGEX =
  /^\/(watch\/providers\/(movie|tv)|discover\/(movie|tv)|search\/(movie|tv)|(movie|tv)\/\d+(\/(watch\/providers|videos))?|tv\/\d+\/season\/\d+|tv\/\d+\/(episode_groups|external_ids)|tv\/episode_group\/[a-zA-Z0-9]+)$/;

const ALLOWED_APPEND_TOKENS = new Set([
  'videos',
  'credits',
  'recommendations',
  'similar',
  'release_dates',
  'content_ratings',
  'watch/providers',
  'episode_groups',
  'external_ids',
]);

const LANGUAGE_PARAMS = { language: /^[a-z]{2}(?:-[a-z]{2})?$/i };
const REGION = /^[a-z]{2}$/i;
const PAGE_PARAMS = { ...LANGUAGE_PARAMS, page: /^\d{1,2}$/, include_adult: /^(?:true|false)$/ };
const SEARCH_PARAMS = { ...PAGE_PARAMS, query: /^.{1,100}$/su };
const DISCOVER_PARAMS = {
  ...PAGE_PARAMS,
  watch_region: REGION,
  with_watch_providers: /^(?:[1-9]\d{0,9})(?:[|,][1-9]\d{0,9})*$/,
  with_watch_monetization_types: /^(?:flatrate|free|ads|rent|buy)(?:[|,](?:flatrate|free|ads|rent|buy))*$/,
};
const MOVIE_SORT = /^(?:original_title|popularity|revenue|primary_release_date|title|vote_average|vote_count)\.(?:asc|desc)$/;
const TV_SORT = /^(?:first_air_date|name|original_name|popularity|vote_average|vote_count)\.(?:asc|desc)$/;
const DETAIL_PARAMS = { ...LANGUAGE_PARAMS, append_to_response: /^.{1,256}$/ };

const MAX_DISCOVER_PAGES = 60;

function getParamRules(endpoint: string): Readonly<Record<string, RegExp>> {
  switch (endpoint) {
    case '/search/movie': return { ...SEARCH_PARAMS, region: REGION };
    case '/search/tv': return SEARCH_PARAMS;
    case '/discover/movie': return { ...DISCOVER_PARAMS, region: REGION, sort_by: MOVIE_SORT };
    case '/discover/tv': return { ...DISCOVER_PARAMS, sort_by: TV_SORT };
    case '/watch/providers/movie':
    case '/watch/providers/tv': return { ...LANGUAGE_PARAMS, watch_region: REGION };
  }
  if (/^\/(?:movie|tv)\/\d+$/.test(endpoint)) return DETAIL_PARAMS;
  if (/\/(?:videos|season\/\d+)$/.test(endpoint)) return LANGUAGE_PARAMS;
  return {};
}

export function parseParams(endpoint: string, input: unknown): URLSearchParams | null {
  if (input !== undefined && !isJsonObject(input)) return null;

  const rules = getParamRules(endpoint);
  const params = new URLSearchParams();
  for (const [key, rawValue] of Object.entries(input ?? {})) {
    if (!Object.hasOwn(rules, key) || typeof rawValue !== 'string') return null;
    const value = rawValue.trim();
    if (value.length > 256 || !rules[key].test(value)) return null;

    switch (key) {
      case 'page': {
        const page = Number(value);
        if (page < 1 || page > MAX_DISCOVER_PAGES) return null;
        params.set(key, String(page));
        break;
      }
      case 'append_to_response': {
        const tokens = value.split(',').map((token) => token.trim());
        if (tokens.some((token) => !ALLOWED_APPEND_TOKENS.has(token))) return null;
        if (endpoint.startsWith('/movie/')) {
          if (tokens.some((token) => ['content_ratings', 'episode_groups'].includes(token))) return null;
        } else if (tokens.includes('release_dates')) {
          return null;
        }
        params.set(key, [...new Set(tokens)].sort().join(','));
        break;
      }
      case 'language':
        params.set(key, value.toLowerCase().replace(/-[a-z]{2}$/, (region) => region.toUpperCase()));
        break;
      case 'region':
      case 'watch_region':
        params.set(key, value.toUpperCase());
        break;
      default:
        if (value.length > 100) return null;
        params.set(key, value);
    }
  }

  if (rules.language && !params.has('language')) params.set('language', 'en-US');
  if (rules.page && !params.has('page')) params.set('page', '1');
  if (rules.include_adult) params.set('include_adult', 'false');
  if (rules.sort_by && !params.has('sort_by')) params.set('sort_by', 'popularity.desc');
  if (rules.query && !params.has('query')) return null;
  return params;
}
