export { COVER_COLORS, GENRE_NAMES, PROVIDER_ALIASES } from '../../supabase/functions/_shared/catalogMetadata.ts';

export const MAX_PAGES_PER_ENDPOINT = 60;
export const REQUEST_CONCURRENCY = 6;
export const PROGRESSIVE_BATCH_EMIT_INTERVAL = 16;
export const REQUEST_TIMEOUT_MS = 15000;
export const TMDB_CACHE_STALE_TIME = 1000 * 60 * 30;
export const TMDB_CACHE_GC_TIME = 1000 * 60 * 60;
export const MAX_SEARCH_QUERY_LENGTH = 100;
export const SAFE_YOUTUBE_KEY_REGEX = /^[a-zA-Z0-9_-]{6,32}$/;

export const TMDB_STATUS_LABELS: Record<string, string> = {
  'Returning Series': 'Em exibição',
  Ended: 'Finalizada',
  Canceled: 'Cancelada',
  'In Production': 'Em produção',
  Planned: 'Planejada',
  Pilot: 'Piloto',
  Released: 'Lançado',
};
