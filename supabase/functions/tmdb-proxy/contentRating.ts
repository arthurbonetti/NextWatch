import type { SupabaseClient } from 'npm:@supabase/supabase-js@2';

import { isJsonObject } from '../_shared/http.ts';

export async function getVisibleTmdbIds(
  client: SupabaseClient,
  type: 'movie' | 'tv',
  ids: readonly number[],
): Promise<Set<number>> {
  if (!ids.length) return new Set();
  const { data, error } = await client.from('catalog_titles')
    .select('tmdb_id')
    .in('id', [...new Set(ids)].map((id) => `tmdb-${type}-${id}`));
  if (error) throw error;
  return new Set(data.map((item) => item.tmdb_id));
}

export async function filterTmdbTitles(
  client: SupabaseClient,
  type: 'movie' | 'tv',
  payloadText: string,
): Promise<string> {
  const payload: unknown = JSON.parse(payloadText);
  if (!isJsonObject(payload)) return payloadText;

  const results = [payload, payload.recommendations, payload.similar]
    .filter(isJsonObject)
    .filter((group) => Array.isArray(group.results));
  const ids = results.flatMap((group) => (group.results as unknown[])
    .filter(isJsonObject)
    .flatMap((item) => typeof item.id === 'number' ? [item.id] : []));
  const allowed = await getVisibleTmdbIds(client, type, ids);
  for (const group of results) {
    const visible = (group.results as unknown[])
      .filter((item) => isJsonObject(item) && typeof item.id === 'number' && allowed.has(item.id));
    group.results = visible;
    if (typeof group.total_results === 'number') group.total_results = visible.length;
    if (typeof group.total_pages === 'number') group.total_pages = visible.length ? 1 : 0;
  }
  return JSON.stringify(payload);
}
