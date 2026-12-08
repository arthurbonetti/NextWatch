import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import test from 'node:test';

const root = new URL('../', import.meta.url);

const storageMap = new Map<string, string>();
const storageStub = `data:text/javascript,${encodeURIComponent(`
  const store = globalThis.__nextwatchTestAsyncStorage;
  export default {
    async getItem(key) { return store.has(key) ? store.get(key) : null; },
    async setItem(key, value) { store.set(key, value); },
    async removeItem(key) { store.delete(key); },
  };
`)}`;

const supabaseStub = `data:text/javascript,${encodeURIComponent(`
  export const getConfiguredSupabaseClient = () => globalThis.__nextwatchTestSupabaseClient ?? null;
  export const withSupabaseClient = async (fallback, fn) => {
    const client = getConfiguredSupabaseClient();
    if (!client) return fallback;
    try { return await fn(client); } catch { return fallback; }
  };
`)}`;

const avatarsStub = `data:text/javascript,${encodeURIComponent(`
  export const AVATAR_PRESET_IDS = ['matrix', 'kill-bill', 'godfather', 'batman', 'interstellar', 'jurassic', 'naruto', 'fullmetal'];
  export const isAvatarPresetId = (v) => typeof v === 'string' && AVATAR_PRESET_IDS.includes(v);
  export const isAvatarType = (v) => v === 'initials' || v === 'preset' || v === 'custom';
`)}`;

Reflect.set(globalThis, '__nextwatchTestAsyncStorage', storageMap);

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === '@react-native-async-storage/async-storage') {
      return nextResolve(storageStub, context);
    }
    if (specifier === '@/services/supabase') {
      return nextResolve(supabaseStub, context);
    }
    if (specifier === '@/constants/avatars') {
      return nextResolve(avatarsStub, context);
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

const profileRepo = await import('../services/repositories/profileRepo.ts');
const signedUrlCache = await import('../services/avatarSignedUrlCache.ts');
const avatarStorage = await import('../services/avatarStorageService.ts');
const { runSessionSignOutHandlers, runSessionUserChangeHandlers } = await import('../services/sessionLifecycle.ts');

function makeValidPngBytes(width = 128, height = 128): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
    (width >>> 24) & 0xff, (width >>> 16) & 0xff, (width >>> 8) & 0xff, width & 0xff,
    (height >>> 24) & 0xff, (height >>> 16) & 0xff, (height >>> 8) & 0xff, height & 0xff,
    0x08, 0x02, 0x00, 0x00, 0x00,
  ]);
}

test('profileRepo resolves and renews signed avatar URLs and strips signed URLs from persisted cache', async (t) => {
  storageMap.clear();
  signedUrlCache.clearSignedAvatarUrlCache();

  let nowMs = 1_760_000_000_000;
  t.mock.method(Date, 'now', () => nowMs);

  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const avatarPath = `${userId}/avatar-abc123.png`;
  let signCalls = 0;

  const mockClient = {
    from: () => ({
      select: () => ({
        eq: () => ({
          maybeSingle: async () => ({
            data: {
              user_id: userId,
              display_name: 'Arthur',
              avatar_type: 'custom',
              avatar_preset: null,
              avatar_path: avatarPath,
              updated_at: '2026-12-03T12:00:00.000Z',
            },
            error: null,
          }),
        }),
      }),
    }),
    storage: {
      from: () => ({
        createSignedUrl: async (path: string, ttl: number) => {
          signCalls += 1;
          return {
            data: { signedUrl: `https://storage.test/object/sign/avatars/${path}?token=sig-${signCalls}&ttl=${ttl}` },
            error: null,
          };
        },
        remove: async () => ({ error: null }),
      }),
    },
  };

  Reflect.set(globalThis, '__nextwatchTestSupabaseClient', mockClient);
  t.after(() => {
    Reflect.deleteProperty(globalThis, '__nextwatchTestSupabaseClient');
    signedUrlCache.clearSignedAvatarUrlCache();
    storageMap.clear();
  });

  const fetched = await profileRepo.fetchUserProfile(userId);
  assert.ok(fetched);
  assert.equal(fetched.avatarPath, avatarPath);
  assert.match(fetched.avatarUrl ?? '', /token=sig-1/);
  assert.equal(signCalls, 1);

  // Cache hit inside valid window does not re-sign
  const cachedEntry = await signedUrlCache.resolveSignedAvatarUrl(avatarPath);
  assert.equal(cachedEntry?.signedUrl, fetched.avatarUrl);
  assert.equal(signCalls, 1);

  // Persisted cache must not store ephemeral signed URLs
  await profileRepo.writeCachedUserProfile(userId, fetched);
  const rawStored = JSON.parse(storageMap.get(`@nextwatch/profile:${userId}`) ?? '{}') as Record<string, unknown>;
  assert.equal(rawStored.avatarPath, avatarPath);
  assert.equal(rawStored.avatarUrl, null);
  assert.equal(rawStored.avatarUrlExpiresAt, null);

  // Advance clock into refresh buffer (< 30s left) -> cache expires and renews signed URL
  nowMs += (signedUrlCache.AVATAR_SIGNED_URL_TTL_SECONDS - 20) * 1000;
  const cachedProfileAfterExpiry = await profileRepo.readCachedUserProfile(userId);
  assert.equal(cachedProfileAfterExpiry?.avatarUrl, null);

  const renewed = await signedUrlCache.resolveSignedAvatarUrl(avatarPath);
  assert.match(renewed?.signedUrl ?? '', /token=sig-2/);
  assert.equal(signCalls, 2);
});

test('profileRepo enforces owner path on upsert, validates upload bytes/dimensions, and reconciles failed deletions', async (t) => {
  storageMap.clear();
  signedUrlCache.clearSignedAvatarUrlCache();

  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const otherUserId = '660e8400-e29b-41d4-a716-446655440000';
  const activePath = `${userId}/avatar-active.png`;
  const oldPath = `${userId}/avatar-old.png`;
  const missingPath = `${userId}/avatar-gone.png`;

  const removedPaths: string[] = [];
  let failOldRemoval = true;
  let uploadedCacheControl: string | undefined;

  const mockClient = {
    storage: {
      from: () => ({
        upload: async (path: string, _body: ArrayBuffer, opts: { cacheControl?: string }) => {
          uploadedCacheControl = opts.cacheControl;
          return { data: { path }, error: null };
        },
        createSignedUrl: async (path: string) => ({
          data: { signedUrl: `https://storage.test/sign/${path}` },
          error: null,
        }),
        remove: async (paths: string[]) => {
          const target = paths[0]!;
          if (target === oldPath && failOldRemoval) {
            return { error: { message: 'Temporary storage error', statusCode: 500 } };
          }
          if (target === missingPath) {
            return { error: { message: 'Object not found', statusCode: 404 } };
          }
          removedPaths.push(target);
          return { error: null };
        },
      }),
    },
  };

  Reflect.set(globalThis, '__nextwatchTestSupabaseClient', mockClient);
  t.after(() => {
    Reflect.deleteProperty(globalThis, '__nextwatchTestSupabaseClient');
    signedUrlCache.clearSignedAvatarUrlCache();
    storageMap.clear();
  });

  // Rejects cross-user avatar path before hitting DB
  await assert.rejects(
    profileRepo.upsertUserProfile(userId, {
      displayName: 'Arthur',
      avatarType: 'custom',
      avatarPreset: null,
      avatarPath: `${otherUserId}/avatar-stolen.png`,
    }),
    /inválido/i,
  );

  // Upload validates image dimensions/bytes and uses short cacheControl + signed URL
  const uploaded = await avatarStorage.uploadCustomAvatar(userId, {
    uri: 'file:///avatar.png',
    bytes: makeValidPngBytes(256, 256),
    contentType: 'image/png',
    extension: 'png',
  });
  assert.equal(uploaded.path.startsWith(`${userId}/avatar-`), true);
  assert.match(uploaded.signedUrl, /^https:\/\/storage\.test\/sign\//);
  assert.equal(uploadedCacheControl, avatarStorage.AVATAR_UPLOAD_CACHE_CONTROL);

  // Corrupted image bytes are rejected on upload
  await assert.rejects(
    avatarStorage.uploadCustomAvatar(userId, {
      uri: 'file:///bad.png',
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      contentType: 'image/png',
      extension: 'png',
    }),
    /corrompido|incompleto/i,
  );

  // deleteCustomAvatar treats 404 as ok and 500 as failure, allowing durable enqueue + reconciliation
  assert.deepEqual(await avatarStorage.deleteCustomAvatar(missingPath), { ok: true });
  const failedDelete = await avatarStorage.deleteCustomAvatar(oldPath);
  assert.equal(failedDelete.ok, false);

  await avatarStorage.enqueuePendingAvatarDeletion(userId, oldPath);
  await avatarStorage.enqueuePendingAvatarDeletion(userId, activePath);
  await avatarStorage.enqueuePendingAvatarDeletion(userId, `${otherUserId}/avatar-foreign.png`);

  // First reconciliation fails for oldPath (kept in queue) and skips activePath/foreign
  await avatarStorage.reconcilePendingAvatarDeletions(userId, activePath);
  assert.deepEqual(await avatarStorage.readPendingAvatarDeletions(userId), [oldPath]);

  // Second reconciliation succeeds and drains the queue without touching activePath
  failOldRemoval = false;
  await avatarStorage.reconcilePendingAvatarDeletions(userId, activePath);
  assert.deepEqual(removedPaths, [oldPath]);
  assert.deepEqual(await avatarStorage.readPendingAvatarDeletions(userId), []);
});

test('avatar URL requests deduplicate and cannot restore the cache after a session transition', async (t) => {
  const path = '550e8400-e29b-41d4-a716-446655440000/avatar-abc123.png';
  const delayed = Promise.withResolvers<{ data: { signedUrl: string }; error: null }>();
  let signCalls = 0;
  Reflect.set(globalThis, '__nextwatchTestSupabaseClient', {
    storage: {
      from: () => ({
        createSignedUrl: () => {
          signCalls++;
          return signCalls === 1
            ? delayed.promise
            : Promise.resolve({ data: { signedUrl: 'https://storage.test/new' }, error: null });
        },
      }),
    },
  });
  t.after(() => {
    Reflect.deleteProperty(globalThis, '__nextwatchTestSupabaseClient');
    signedUrlCache.clearSignedAvatarUrlCache();
  });

  const original = signedUrlCache.resolveSignedAvatarUrl(path);
  const duplicate = signedUrlCache.resolveSignedAvatarUrl(path);
  assert.equal(signCalls, 1);
  await runSessionUserChangeHandlers('550e8400-e29b-41d4-a716-446655440001');
  const fresh = await signedUrlCache.resolveSignedAvatarUrl(path);

  delayed.resolve({ data: { signedUrl: 'https://storage.test/old' }, error: null });
  assert.deepEqual(await Promise.all([original, duplicate]), [null, null]);
  assert.equal(signCalls, 2);
  assert.equal(signedUrlCache.getValidCachedSignedAvatarUrl(path), fresh);

  await runSessionSignOutHandlers();
  assert.equal(signedUrlCache.getValidCachedSignedAvatarUrl(path), null);
});

test('a busca do perfil distingue registro ausente, erro do servidor e falha de rede', async (t) => {
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const failure = new Error('Falha temporária');
  let read = async () => ({ data: null, error: null as Error | null });
  Reflect.set(globalThis, '__nextwatchTestSupabaseClient', {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: () => read() }) }) }),
  });
  t.after(() => Reflect.deleteProperty(globalThis, '__nextwatchTestSupabaseClient'));

  assert.equal(await profileRepo.fetchUserProfile(userId), null);
  read = async () => ({ data: null, error: failure });
  await assert.rejects(profileRepo.fetchUserProfile(userId), failure);
  read = async () => { throw failure; };
  await assert.rejects(profileRepo.fetchUserProfile(userId), failure);
});

test('alterar só o nome preserva no servidor a foto escolhida em outro aparelho', async (t) => {
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const photo = userId + '/avatar-outra.png';
  let changes: Record<string, unknown> = {};
  const select = () => ({ single: async () => ({
    data: { user_id: userId, display_name: 'Novo nome', avatar_type: 'custom', avatar_path: photo },
    error: null,
  }) });
  Reflect.set(globalThis, '__nextwatchTestSupabaseClient', {
    from: () => ({
      update: (fields: typeof changes) => {
        changes = fields;
        return { eq: (column: string, id: string) => {
          assert.equal(column, 'user_id');
          assert.equal(id, userId);
          return { select };
        } };
      },
    }),
  });
  t.after(() => Reflect.deleteProperty(globalThis, '__nextwatchTestSupabaseClient'));
  const saved = await profileRepo.upsertUserProfile(userId, { displayName: 'Novo nome' });
  assert.equal(changes.display_name, 'Novo nome');
  assert.deepEqual(Object.keys(changes).sort(), ['display_name', 'updated_at']);
  assert.equal(saved.avatarPath, photo);
});
