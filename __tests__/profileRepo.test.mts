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
  profileRepo.clearSignedAvatarUrlCache();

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
    profileRepo.clearSignedAvatarUrlCache();
    storageMap.clear();
  });

  const fetched = await profileRepo.fetchUserProfile(userId);
  assert.ok(fetched);
  assert.equal(fetched.avatarPath, avatarPath);
  assert.match(fetched.avatarUrl ?? '', /token=sig-1/);
  assert.equal(signCalls, 1);

  // Cache hit inside valid window does not re-sign
  const cachedEntry = await profileRepo.resolveSignedAvatarUrl(avatarPath);
  assert.equal(cachedEntry?.signedUrl, fetched.avatarUrl);
  assert.equal(signCalls, 1);

  // Persisted cache must not store ephemeral signed URLs
  await profileRepo.writeCachedUserProfile(userId, fetched);
  const rawStored = JSON.parse(storageMap.get(`@nextwatch/profile:${userId}`) ?? '{}') as Record<string, unknown>;
  assert.equal(rawStored.avatarPath, avatarPath);
  assert.equal(rawStored.avatarUrl, null);
  assert.equal(rawStored.avatarUrlExpiresAt, null);

  // Advance clock into refresh buffer (< 30s left) -> cache expires and renews signed URL
  nowMs += (profileRepo.AVATAR_SIGNED_URL_TTL_SECONDS - 20) * 1000;
  const cachedProfileAfterExpiry = await profileRepo.readCachedUserProfile(userId);
  assert.equal(cachedProfileAfterExpiry?.avatarUrl, null);

  const renewed = await profileRepo.resolveSignedAvatarUrl(avatarPath);
  assert.match(renewed?.signedUrl ?? '', /token=sig-2/);
  assert.equal(signCalls, 2);
});

test('profileRepo enforces owner path on upsert, validates upload bytes/dimensions, and reconciles failed deletions', async (t) => {
  storageMap.clear();
  profileRepo.clearSignedAvatarUrlCache();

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
    profileRepo.clearSignedAvatarUrlCache();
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
  const uploaded = await profileRepo.uploadCustomAvatar(userId, {
    uri: 'file:///avatar.png',
    bytes: makeValidPngBytes(256, 256),
    contentType: 'image/png',
    extension: 'png',
  });
  assert.equal(uploaded.path.startsWith(`${userId}/avatar-`), true);
  assert.match(uploaded.signedUrl, /^https:\/\/storage\.test\/sign\//);
  assert.equal(uploadedCacheControl, profileRepo.AVATAR_UPLOAD_CACHE_CONTROL);

  // Corrupted image bytes are rejected on upload
  await assert.rejects(
    profileRepo.uploadCustomAvatar(userId, {
      uri: 'file:///bad.png',
      bytes: new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
      contentType: 'image/png',
      extension: 'png',
    }),
    /corrompido|incompleto/i,
  );

  // deleteCustomAvatar treats 404 as ok and 500 as failure, allowing durable enqueue + reconciliation
  assert.deepEqual(await profileRepo.deleteCustomAvatar(missingPath), { ok: true });
  const failedDelete = await profileRepo.deleteCustomAvatar(oldPath);
  assert.equal(failedDelete.ok, false);

  await profileRepo.enqueuePendingAvatarDeletion(userId, oldPath);
  await profileRepo.enqueuePendingAvatarDeletion(userId, activePath);
  await profileRepo.enqueuePendingAvatarDeletion(userId, `${otherUserId}/avatar-foreign.png`);

  // First reconciliation fails for oldPath (kept in queue) and skips activePath/foreign
  await profileRepo.reconcilePendingAvatarDeletions(userId, activePath);
  assert.deepEqual(await profileRepo.readPendingAvatarDeletions(userId), [oldPath]);

  // Second reconciliation succeeds and drains the queue without touching activePath
  failOldRemoval = false;
  await profileRepo.reconcilePendingAvatarDeletions(userId, activePath);
  assert.deepEqual(removedPaths, [oldPath]);
  assert.deepEqual(await profileRepo.readPendingAvatarDeletions(userId), []);
});
