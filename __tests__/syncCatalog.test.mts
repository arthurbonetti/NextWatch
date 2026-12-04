import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

type RpcCall = { fn: string; args: Record<string, unknown> };
type UpdateCall = { payload: Record<string, unknown>; provider: string };

const rpcCalls: RpcCall[] = [];
const updateCalls: UpdateCall[] = [];

const supabaseJsStub = `data:text/javascript,${encodeURIComponent(`
  export const createClient = () => globalThis.__mockSyncAdminClient;
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'npm:@supabase/supabase-js@2') {
      return nextResolve(supabaseJsStub, context);
    }
    return nextResolve(specifier, context);
  },
});

Reflect.set(globalThis, '__mockSyncAdminClient', {
  rpc: async (fn: string, args: Record<string, unknown>) => {
    rpcCalls.push({ fn, args });
    if (fn === 'verify_catalog_sync_secret') {
      return { data: args.p_token === 'valid-secret', error: null };
    }
    if (fn === 'prune_catalog_provider') {
      return { data: 2, error: null };
    }
    return { data: Array.isArray(args.p_titles) ? args.p_titles.length : 0, error: null };
  },
  from: (table: string) => {
    assert.equal(table, 'catalog_sync_state');
    return {
      update: (payload: Record<string, unknown>) => ({
        eq: async (_col: string, provider: string) => {
          updateCalls.push({ payload, provider });
          return { error: null };
        },
      }),
    };
  },
});

test('sync-catalog supports daily recent mode without pruning and partitions 500+ page catalogs by date', async (t) => {
  const env = {
    SUPABASE_URL: 'https://supabase.test',
    SUPABASE_SERVICE_ROLE_KEY: 'service-role-secret',
    TMDB_API_TOKEN: 'tmdb-token',
  };
  let handler!: (req: Request) => Promise<Response>;
  const originalDeno = Reflect.get(globalThis, 'Deno');
  Reflect.set(globalThis, 'Deno', {
    env: { get: (key: keyof typeof env) => env[key] },
    serve: (callback: typeof handler) => {
      handler = callback;
    },
  });
  t.after(() => Reflect.set(globalThis, 'Deno', originalDeno));

  const seenDiscoverUrls: URL[] = [];
  t.mock.method(globalThis, 'fetch', async (input: URL | string) => {
    const url = new URL(input);
    seenDiscoverUrls.push(url);
    if (url.pathname.startsWith('/3/watch/providers/')) {
      return Response.json({ results: [{ provider_id: 8, provider_name: 'Netflix' }] });
    }
    if (url.pathname === '/3/discover/tv') {
      return Response.json({
        total_pages: 1,
        results: [{ id: 10, name: 'Série Recente', first_air_date: '2026-12-01' }],
      });
    }
    assert.equal(url.pathname, '/3/discover/movie');
    const gte = url.searchParams.get('primary_release_date.gte');
    const lte = url.searchParams.get('primary_release_date.lte');
    const page = Number(url.searchParams.get('page') ?? '1');

    if (gte && lte) {
      if (gte === '2025-01-01' && lte.endsWith('-12-31')) {
        return Response.json({
          total_pages: 500,
          results: [{ id: 1001, title: 'Filme Bloco Grande', release_date: '2025-06-01' }],
        });
      }
      if (gte === '2025-01-01') {
        return Response.json({
          total_pages: 2,
          results: [{ id: 1002 + page, title: `Filme Metade 1 P${page}`, release_date: '2025-03-01' }],
        });
      }
      if (gte.startsWith('2025-') || gte.startsWith('2026-')) {
        return Response.json({
          total_pages: 1,
          results: [{ id: 1010, title: 'Filme Metade 2', release_date: '2026-01-10' }],
        });
      }
      return Response.json({ total_pages: 1, results: [] });
    }

    if (url.searchParams.get('sort_by') === 'primary_release_date.desc') {
      return Response.json({
        total_pages: 12,
        results: [{ id: 2001, title: 'Lançamento Novo', release_date: '2026-12-01' }],
      });
    }

    return Response.json({
      total_pages: 500,
      results: [{ id: 3001, title: 'Popular 1', release_date: '2024-05-01' }],
    });
  });

  await import('../supabase/functions/sync-catalog/index.ts');

  // 1) Verifica modo incremental diário ('recent'): limita maxPages e não faz prune
  rpcCalls.length = 0;
  updateCalls.length = 0;
  const recentRes = await handler(
    new Request('https://fn.test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-sync-secret': 'valid-secret',
      },
      body: JSON.stringify({ provider: 'Netflix', mode: 'recent', maxPages: 2 }),
    }),
  );
  assert.equal(recentRes.status, 200);
  assert.equal(recentRes.headers.get('Content-Type'), 'application/json');
  assert.equal(recentRes.headers.get('Access-Control-Allow-Origin'), null);
  const recentJson = (await recentRes.json()) as Record<string, unknown>;
  assert.equal(recentJson.mode, 'recent');
  assert.equal(recentJson.status, 'ok');
  assert.equal(recentJson.pruned, 0);
  assert.ok(rpcCalls.some((c) => c.fn === 'reconcile_catalog_batch'));
  assert.equal(rpcCalls.some((c) => c.fn === 'prune_catalog_provider'), false);
  const finalRecentUpdate = updateCalls.at(-1)?.payload ?? {};
  assert.ok('last_recent_sync_at' in finalRecentUpdate);
  assert.equal('title_count' in finalRecentUpdate, false);

  // 2) Verifica modo 'full' quando movie bate 500 páginas: particiona por datas, subdivide e executa prune
  rpcCalls.length = 0;
  updateCalls.length = 0;
  seenDiscoverUrls.length = 0;
  const fullRes = await handler(
    new Request('https://fn.test', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer service-role-secret',
      },
      body: JSON.stringify({ provider: 'Netflix', mode: 'full' }),
    }),
  );
  assert.equal(fullRes.status, 200);
  const fullJson = (await fullRes.json()) as Record<string, unknown>;
  assert.equal(fullJson.mode, 'full');
  assert.equal(fullJson.partitionedEndpoints, 1);
  assert.equal(fullJson.pruned, 2);
  assert.ok(rpcCalls.some((c) => c.fn === 'prune_catalog_provider'));
  assert.ok(seenDiscoverUrls.some((u) => u.searchParams.get('primary_release_date.gte') === '2025-01-01'));
  const finalFullUpdate = updateCalls.at(-1)?.payload ?? {};
  assert.ok('last_complete_sync_at' in finalFullUpdate);
  assert.ok('last_recent_sync_at' in finalFullUpdate);
});
