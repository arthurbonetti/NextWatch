import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';
import { createElement, type ComponentProps, type PropsWithChildren } from 'react';

import type { ProfileDetailsForm } from '../components/organisms/Profile/ProfileDetailsForm.tsx';
import type { UpsertUserProfileInput, UserProfileRecord } from '../services/repositories/profileRepo.ts';
import { act, hookHarness, registerHookMocks, waitFor } from './helpers/hookHarness.mts';

const user = { id: '550e8400-e29b-41d4-a716-446655440000', name: 'Ana', email: 'ana@example.com' };
const record: UserProfileRecord = {
  userId: user.id, displayName: 'Ana Silva', avatarType: 'custom', avatarPreset: null,
  avatarPath: user.id + '/avatar-foto.png', avatarUrl: null, updatedAt: '2026-12-01',
};

let fetchProfile: () => Promise<UserProfileRecord | null>;
let cached: UserProfileRecord | null;
let signCalls: number;
let failSigning: boolean;
const writes: UpsertUserProfileInput[] = [];
const deletions: string[] = [];
let form: ComponentProps<typeof ProfileDetailsForm>;
const childrenOnly = ({ children }: PropsWithChildren) => children;

registerHookMocks({
  '@/contexts/AuthContext': { useAuth: () => ({ user, authReady: true, isConnected: true }) },
  '@/services/authService': { updateAuthDisplayName: async () => {} },
  '@/services/queryClient': { getSessionQueryCacheVersion: () => 0 },
  '@/services/repositories/profileRepo': {
    fetchUserProfile: () => fetchProfile(),
    readCachedUserProfile: async () => cached,
    writeCachedUserProfile: async () => {},
    upsertUserProfile: async (_id: string, input: UpsertUserProfileInput) => {
      writes.push(input);
      return { ...record, displayName: input.displayName };
    },
  },
  '@/services/avatarStorageService': {
    uploadCustomAvatar: async () => assert.fail('Upload inesperado'),
    deleteCustomAvatar: async (path: string) => { deletions.push(path); return { ok: true }; },
    enqueuePendingAvatarDeletion: async () => {},
    reconcilePendingAvatarDeletions: async () => {},
  },
  '@/services/supabase': {
    getConfiguredSupabaseClient: () => ({
      storage: { from: () => ({
        createSignedUrl: async () => {
          signCalls++;
          if (failSigning) {
            failSigning = false;
            return { data: null, error: new Error('Falha temporária') };
          }
          return { data: { signedUrl: 'https://storage.test/foto-' + signCalls }, error: null };
        },
      }) },
    }),
  },
  '@/constants/avatars': { isAvatarPresetId: () => true, getAvatarPresetById: () => null, getAvatarPresetSource: () => null },
  '@/contexts/ThemeContext': { useTheme: () => ({ colors: {} }), useThemedStyles: () => ({}) },
  'react-native': { Platform: { OS: 'web' }, KeyboardAvoidingView: childrenOnly,
    ScrollView: childrenOnly, View: childrenOnly, Pressable: childrenOnly, Linking: {} },
  'react-native-safe-area-context': { SafeAreaView: childrenOnly },
  'expo-router': { Redirect: () => null },
  '@expo/vector-icons/MaterialIcons': { default: () => null },
  '@/components/atoms/AppText': { AppText: () => null },
  '@/components/atoms/AppButton': { AppButton: () => null },
  '@/components/atoms/FadeInBlock': { FadeInBlock: childrenOnly },
  '@/components/atoms/CollapsibleSection': { CollapsibleSection: () => null },
  'expo-image': {
    Image: ({ source, onError }: { source: { uri: string }; onError: () => void }) =>
      createElement('img', { src: source.uri, onError }),
  },
  '@/components/organisms/AuthStatusBanners': { StatusFeedbackBanner: () => null },
  '@/components/organisms/ScreenHeader': { ScreenHeader: () => null },
  '@/components/organisms/Profile/AvatarPickerSection': { AvatarPickerSection: () => null },
  '@/components/organisms/Profile/PasswordChangeSection': { PasswordChangeSection: () => null },
  '@/components/organisms/Profile/ProfileDetailsForm': {
    ProfileDetailsForm: (props: typeof form) => { form = props; return props.topSlot; },
  },
  '@/services/avatarPickerService': { pickAvatarAssetFromLibrary: async () => null },
  '@/utils/haptics': { triggerSelectionHaptic: () => {} },
});

const { useProfile } = await import('../hooks/useProfile.ts');
const { default: EditProfileScreen } = await import('../app/edit-profile.tsx');
const { clearSignedAvatarUrlCache } = await import('../services/avatarSignedUrlCache.ts');

beforeEach(() => {
  clearSignedAvatarUrlCache();
  fetchProfile = async () => record;
  cached = null;
  failSigning = false;
  signCalls = 0;
  writes.length = deletions.length = 0;
});

test('salvar antes de carregar o perfil recusa a mutação sem gravar nem excluir a foto', async (t) => {
  fetchProfile = async () => null;
  const hook = await hookHarness(t).mount(useProfile);
  await waitFor(() => assert.equal(hook.current.isLoading, false));
  await act(async () => {
    await assert.rejects(hook.current.updateProfile({
      name: 'Novo nome', avatarType: 'initials', avatarPreset: null,
    }), /perfil/i);
  });
  assert.deepEqual(writes, []);
  assert.deepEqual(deletions, []);
  assert.equal(hook.current.isProfileReady, false);
});

test('o nome digitado antes do carregamento mantém a foto que chegou do servidor', async (t) => {
  const remote = Promise.withResolvers<UserProfileRecord>();
  fetchProfile = () => remote.promise;
  await hookHarness(t).mount(() => null, EditProfileScreen);
  await act(() => form.onChangeName('Ana Maria'));
  assert.equal(form.hasProfileChanges, false);
  await act(() => remote.resolve(record));
  await waitFor(() => assert.equal(document.querySelector('img')?.src, 'https://storage.test/foto-1'));
  assert.equal(form.name, 'Ana Maria');
  await act(() => form.onSaveProfile());
  await waitFor(() => assert.equal(writes.length, 1));
  assert.equal(writes[0].displayName, 'Ana Maria');
  assert.deepEqual(writes[0], { displayName: 'Ana Maria' });
  assert.deepEqual(deletions, []);
});

test('a falha de leitura mantém o registro confirmado do cache disponível', async (t) => {
  cached = record;
  fetchProfile = async () => { throw new Error('Sem conexão'); };
  const hook = await hookHarness(t).mount(useProfile);
  await waitFor(() => assert.equal(hook.current.isProfileError, true));
  assert.equal(hook.current.isProfileReady, true);
  assert.equal(hook.current.profile?.avatarPath, record.avatarPath);
});

test('o React Query repete uma assinatura que falhou e recupera a foto', async (t) => {
  failSigning = true;
  const harness = hookHarness(t);
  harness.client.setQueryDefaults(['avatarSignedUrl'], { retry: 1, retryDelay: 1 });
  const hook = await harness.mount(useProfile);
  await waitFor(() => assert.equal(hook.current.profile?.avatarUrl, 'https://storage.test/foto-2'));
  assert.equal(signCalls, 2);
});

test('a renovação forçada é compartilhada entre componentes e liberada após 30 segundos', async (t) => {
  let now = Date.now();
  const harness = hookHarness(t);
  const hook = await harness.mount(() => [useProfile(), useProfile()]);
  await waitFor(() => assert.ok(hook.current[0].profile?.avatarUrl));
  t.mock.method(Date, 'now', () => now);
  await act(async () => {
    await Promise.all(hook.current.map((profile) => profile.refreshAvatarUrl()));
    now += 29_999;
    await hook.current[1].refreshAvatarUrl();
    assert.equal(signCalls, 2);
    now++;
    await hook.current[0].refreshAvatarUrl();
    assert.equal(signCalls, 3);
  });
});

test('a prévia tenta exibir a nova URL após o erro da imagem anterior', async (t) => {
  await hookHarness(t).mount(() => null, EditProfileScreen);
  await waitFor(() => assert.equal(document.querySelector('img')?.src, 'https://storage.test/foto-1'));
  await act(() => {
    document.querySelector('img')!.dispatchEvent(new window.Event('error'));
  });
  await waitFor(() => assert.equal(document.querySelector('img')?.src, 'https://storage.test/foto-2'));
  assert.equal(signCalls, 2);
});
