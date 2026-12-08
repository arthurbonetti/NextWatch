import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);
const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const client = {};
  export const getConfiguredSupabaseClient = () => currentClient;
  let currentClient = client;
  export const setMockClient = (next) => { currentClient = next; };
  export const withSupabaseClient = async (fallback, fn) => {
    if (!currentClient) return fallback;
    try { return await fn(currentClient); } catch { return fallback; }
  };
  export const classifySupabaseError = (error) => {
    if (!error) return 'ok';
    const status = typeof error.status === 'number' ? error.status : null;
    if (status !== null && status >= 400 && status < 500 && status !== 401 && status !== 403 && status !== 408 && status !== 429) {
      return 'drop';
    }
    const code = typeof error.code === 'string' ? error.code : '';
    if (code.startsWith('22') || code.startsWith('23') || code.startsWith('PGRST1') || code.startsWith('PGRST2')) {
      return 'drop';
    }
    return 'retry';
  };
`)}`;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@/services/supabase') return nextResolve(supabaseStub, context);
    if (specifier === 'react-native') {
      return nextResolve('data:text/javascript,export const Platform = { OS: "web" }, AppState = {}', context);
    }
    if (specifier.startsWith('@/')) {
      return nextResolve(new URL(`${specifier.slice(2)}.ts`, root).href, context);
    }
    if (
      context.parentURL?.startsWith(root.href) &&
      !context.parentURL.includes('/node_modules/') &&
      specifier.startsWith('.') &&
      !/\.[a-z]+$/.test(specifier)
    ) {
      return nextResolve(`${specifier}.ts`, context);
    }
    return nextResolve(specifier, context);
  },
});

const { client, setMockClient } = await import(supabaseStub);
const {
  insertDrawHistoryEntry,
  updateDrawHistoryAction,
} = await import('../services/repositories/drawHistoryRepo.ts');

test('insertDrawHistoryEntry envia client_event_id e recupera linha existente em conflito 23505', async () => {
  setMockClient(client);
  let insertedPayload: Record<string, unknown> | null = null;
  let lookupArgs: Array<[string, unknown]> = [];

  client.from = () => ({
    insert(payload: Record<string, unknown>) {
      insertedPayload = payload;
      return {
        select: () => ({
          single: async () => ({
            data: null,
            error: { code: '23505', message: 'duplicate key value violates unique constraint' },
            status: 409,
          }),
        }),
      };
    },
    select() {
      const chain = {
        eq(col: string, val: unknown) {
          lookupArgs.push([col, val]);
          return chain;
        },
        maybeSingle: async () => ({
          data: {
            id: 42,
            user_id: 'alice',
            client_event_id: 'evt-123',
            tmdb_id: 'movie:1',
            sorteado_em: '2026-12-08T10:00:00.000Z',
            acao: 'sem ação',
            title: 'Filme',
            kind: 'Filme',
            tmdb_poster_path: '/p.jpg',
            color: '#112233',
          },
          error: null,
        }),
      };
      return chain;
    },
  });

  const outcome = await insertDrawHistoryEntry('alice', {
    id: 'local-evt-123',
    clientEventId: 'evt-123',
    tmdbId: 'movie:1',
    sorteadoEm: '2026-12-08T10:00:00.000Z',
    acao: 'sem ação',
    title: 'Filme',
    kind: 'Filme',
    tmdbPosterPath: '/p.jpg',
    color: '#112233',
  });

  assert.equal(insertedPayload?.client_event_id, 'evt-123');
  assert.deepEqual(lookupArgs, [['user_id', 'alice'], ['client_event_id', 'evt-123']]);
  assert.equal(outcome.status, 'ok');
  if (outcome.status === 'ok') {
    assert.equal(outcome.saved.id, '42');
    assert.equal(outcome.saved.clientEventId, 'evt-123');
  }
});

test('insertDrawHistoryEntry retorna drop com errorMessage em violação 23514', async () => {
  setMockClient(client);
  client.from = () => ({
    insert() {
      return {
        select: () => ({
          single: async () => ({
            data: null,
            error: { code: '23514', message: 'violates check constraint user_draw_history_acao_check' },
            status: 400,
          }),
        }),
      };
    },
  });

  const outcome = await insertDrawHistoryEntry('alice', {
    id: 'local-evt-999',
    clientEventId: 'evt-999',
    tmdbId: 'movie:1',
    sorteadoEm: '2026-12-08T10:00:00.000Z',
    acao: 'sem ação',
  });

  assert.equal(outcome.status, 'drop');
  if (outcome.status !== 'ok') {
    assert.match(outcome.errorMessage ?? '', /user_draw_history_acao_check/);
  }
});

test('updateDrawHistoryAction atualiza por client_event_id para ID local e por id para ID remoto', async () => {
  setMockClient(client);
  const filters: Array<[string, unknown]> = [];

  client.from = () => ({
    update() {
      const chain = {
        eq(col: string, val: unknown) {
          filters.push([col, val]);
          return chain;
        },
        select: async () => ({ data: [{ id: 42 }], error: null, status: 200 }),
      };
      return chain;
    },
  });

  const localOutcome = await updateDrawHistoryAction('alice', 'local-evt-123', 'salvou', {
    clientEventId: 'evt-123',
  });
  assert.equal(localOutcome, 'ok');
  assert.deepEqual(filters, [['client_event_id', 'evt-123'], ['user_id', 'alice']]);

  filters.length = 0;
  const remoteOutcome = await updateDrawHistoryAction('alice', '42', 'assistiu', {
    clientEventId: 'evt-123',
  });
  assert.equal(remoteOutcome, 'ok');
  assert.deepEqual(filters, [['id', '42'], ['user_id', 'alice']]);
});
