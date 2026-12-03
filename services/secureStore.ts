import * as ExpoSecureStore from 'expo-secure-store';
import { Platform } from 'react-native';

import {
  CHUNK_MAX_BYTES,
  itemChunkKey,
  metaChunkKey,
  parseChunkCount,
  sanitizeStorageKey,
  splitUtf8Chunks,
} from '@/utils/secureStoreChunking';

const SECURE_PREFIX = 'nextwatch_secure_';
const SAFE_KEY_PATTERN = /^[a-zA-Z0-9._-]+$/;
const MAX_SECRET_LENGTH = 2048;
const MAX_CHUNKS = 256;

function assertValidKey(key: string): void {
  if (!key || !SAFE_KEY_PATTERN.test(key)) {
    throw new Error('Chave de armazenamento seguro inválida.');
  }
}

/**
 * Armazenamento seguro para credenciais de autenticação.
 * - iOS/Android: utiliza Keychain/Keystore nativo via `expo-secure-store` (sem fallback em texto claro).
 * - Web: utiliza `sessionStorage` isolado à aba (sem persistência em `localStorage`).
 */
export const SecureStore = {
  async setItemAsync(key: string, value: string): Promise<void> {
    assertValidKey(key);
    if (!value || value.length > MAX_SECRET_LENGTH) {
      throw new Error('Valor inválido ou excede o limite de armazenamento seguro.');
    }

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(`${SECURE_PREFIX}${key}`, value);
      }
      return;
    }

    await ExpoSecureStore.setItemAsync(`${SECURE_PREFIX}${key}`, value, {
      keychainAccessible: ExpoSecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY,
    });
  },

  async getItemAsync(key: string): Promise<string | null> {
    assertValidKey(key);

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return window.sessionStorage.getItem(`${SECURE_PREFIX}${key}`);
      }
      return null;
    }

    return ExpoSecureStore.getItemAsync(`${SECURE_PREFIX}${key}`);
  },

  async deleteItemAsync(key: string): Promise<void> {
    assertValidKey(key);

    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(`${SECURE_PREFIX}${key}`);
      }
      return;
    }

    await ExpoSecureStore.deleteItemAsync(`${SECURE_PREFIX}${key}`);
  },
};

// O ponteiro é o único registro publicado. Cada slot tem seu próprio contador
// para permitir a limpeza de uma gravação interrompida, mesmo depois de reiniciar.
type Slot = 'a' | 'b';

async function readCount(key: string): Promise<number> {
  const raw = await SecureStore.getItemAsync(metaChunkKey(key));
  if (raw === null) return 0;
  const count = parseChunkCount(raw);
  if (!count) throw new Error('Contador de sessão inválido.');
  return count;
}

async function clearChunks(key: string, expectedCount?: number): Promise<void> {
  const count = expectedCount ?? await readCount(key);
  for (let i = 0; i < count; i++) await SecureStore.deleteItemAsync(itemChunkKey(key, i));
  if (count) await SecureStore.deleteItemAsync(metaChunkKey(key));
}

// Versões antigas podiam deixar partes sem contador se o processo fosse encerrado.
async function clearLegacyStorage(key: string): Promise<void> {
  const count = await readCount(key);
  let end = count;
  while (end < MAX_CHUNKS && await SecureStore.getItemAsync(itemChunkKey(key, end)) !== null) end++;
  for (let i = end - 1; i >= count; i--) await SecureStore.deleteItemAsync(itemChunkKey(key, i));
  await clearChunks(key, count);
  await SecureStore.deleteItemAsync(key);
}

async function readSlot(key: string): Promise<Slot | null> {
  const slot = await SecureStore.getItemAsync(key + '.__active');
  if (slot !== null && slot !== 'a' && slot !== 'b') throw new Error('Versão de sessão inválida.');
  return slot;
}

const keyOperationQueue = new Map<string, Promise<unknown>>();

function enqueueKeyOperation<T>(safeKey: string, task: () => Promise<T>): Promise<T> {
  const prev = keyOperationQueue.get(safeKey) ?? Promise.resolve();
  const next = prev.catch(() => undefined).then(task);
  const tracked = next.finally(() => {
    if (keyOperationQueue.get(safeKey) === tracked) {
      keyOperationQueue.delete(safeKey);
    }
  });
  keyOperationQueue.set(safeKey, tracked);
  return tracked;
}

/**
 * Adaptador de armazenamento compatível com `@supabase/supabase-js` que divide sessões
 * maiores que 2048 bytes em múltiplos chunks no Keychain/Keystore nativo e limpa
 * automaticamente chunks órfãos em atualizações e remoções.
 */
export const SupabaseSecureStorage = {
  getItem(key: string): Promise<string | null> {
    const safeKey = sanitizeStorageKey(key);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        return Promise.resolve(window.sessionStorage.getItem(`${SECURE_PREFIX}${safeKey}`));
      }
      return Promise.resolve(null);
    }

    return enqueueKeyOperation(safeKey, async () => {
      const slot = await readSlot(safeKey);
      const chunkKey = slot ? safeKey + '.' + slot : safeKey;
      const count = await readCount(chunkKey);
      if (!slot && !count) return SecureStore.getItemAsync(safeKey);
      if (!count) throw new Error('Sessão persistida incompleta.');
      const parts: string[] = [];
      for (let i = 0; i < count; i++) {
        const part = await SecureStore.getItemAsync(itemChunkKey(chunkKey, i));
        if (part === null) throw new Error('Sessão persistida incompleta.');
        parts.push(part);
      }
      return parts.join('');
    });
  },

  setItem(key: string, value: string): Promise<void> {
    const safeKey = sanitizeStorageKey(key);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.setItem(`${SECURE_PREFIX}${safeKey}`, value);
      }
      return Promise.resolve();
    }

    if (!value) return SupabaseSecureStorage.removeItem(key);
    return enqueueKeyOperation(safeKey, async () => {
      const active = await readSlot(safeKey);
      const next: Slot = active === 'a' ? 'b' : 'a';
      const target = safeKey + '.' + next;
      const chunks = splitUtf8Chunks(value, CHUNK_MAX_BYTES);
      if (chunks.length > MAX_CHUNKS) throw new Error('Sessão excede o limite de armazenamento.');

      await clearChunks(target);
      await SecureStore.setItemAsync(metaChunkKey(target), String(chunks.length));
      for (const [i, chunk] of chunks.entries()) {
        const partKey = itemChunkKey(target, i);
        await SecureStore.setItemAsync(partKey, chunk);
        if (await SecureStore.getItemAsync(partKey) !== chunk) {
          throw new Error('Falha ao persistir sessão.');
        }
      }
      if (await readCount(target) !== chunks.length) throw new Error('Falha ao persistir a sessão.');
      await SecureStore.setItemAsync(safeKey + '.__active', next);
      if (await readSlot(safeKey) !== next) throw new Error('Falha ao publicar a sessão.');
      if (active) await clearChunks(safeKey + '.' + active);
      await clearLegacyStorage(safeKey);
    });
  },

  removeItem(key: string): Promise<void> {
    const safeKey = sanitizeStorageKey(key);
    if (Platform.OS === 'web') {
      if (typeof window !== 'undefined' && window.sessionStorage) {
        window.sessionStorage.removeItem(`${SECURE_PREFIX}${safeKey}`);
      }
      return Promise.resolve();
    }

    return enqueueKeyOperation(safeKey, async () => {
      await clearLegacyStorage(safeKey);
      await clearChunks(safeKey + '.a');
      await clearChunks(safeKey + '.b');
      await SecureStore.deleteItemAsync(safeKey + '.__active');
    });
  },
};
