import * as Linking from 'expo-linking';
import { useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';

import { useAuth } from '@/contexts/AuthContext';
import {
  getRecoveryHandle,
  subscribeToRecovery,
  type RecoverySessionHandle,
  validateAndPrepareRecoverySession,
} from '@/services/recoveryService';
import {
  buildRecoveryPayloadKey,
  clearPendingRecoveryParams,
  hasRecoveryPayload,
  parseRecoveryUrlParams,
  peekPendingRecoveryParams,
  type RecoveryUrlParams,
} from '@/utils/recoveryUrl';

const DEFAULT_EXPIRED_LINK_MESSAGE =
  'Este link de recuperação expirou ou já foi utilizado. Solicite um novo envio na tela de login.';

function stripRecoveryParamsFromWebUrl(): void {
  if (Platform.OS !== 'web' || typeof window === 'undefined') return;
  try {
    if (window.location.hash || window.location.search) {
      window.history.replaceState(null, '', window.location.pathname || '/reset-password');
    }
  } catch {
    // Ignora falha ao limpar histórico
  }
}

export type UsePasswordRecoveryResult = {
  recoveryHandle: RecoverySessionHandle | null;
  checkingLink: boolean;
  linkErrorMessage: string;
  clearRecoveryState: () => void;
};

export function usePasswordRecovery(): UsePasswordRecoveryResult {
  const { authReady, beginPasswordRecoveryLock } = useAuth();
  const params = useLocalSearchParams<{ code?: string; token_hash?: string; type?: string }>();
  const incomingUrl = Linking.useURL();

  const handle = useSyncExternalStore(subscribeToRecovery, getRecoveryHandle, () => null);
  const [checkingLink, setCheckingLink] = useState(true);
  const [linkErrorMessage, setLinkErrorMessage] = useState('');
  const lastKey = useRef<string | null>(null);
  const validation = useRef<AbortController | null>(null);
  const mounted = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // O replay de efeitos do StrictMode deve reutilizar o mesmo código de uso único.
      queueMicrotask(() => {
        if (!mounted.current) validation.current?.abort();
      });
    };
  }, []);

  useEffect(() => {
    if (!authReady) return;
    const handoffParams = peekPendingRecoveryParams();
    const webHref =
      Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : null;
    const parsedFromUrls = {
      ...parseRecoveryUrlParams(webHref),
      ...parseRecoveryUrlParams(incomingUrl),
    };

    const merged: RecoveryUrlParams = {
      ...(handoffParams ?? {}),
      ...parsedFromUrls,
      ...(typeof params.code === 'string' && params.code ? { code: params.code } : {}),
      ...(typeof params.token_hash === 'string' && params.token_hash
        ? { tokenHash: params.token_hash }
        : {}),
      ...(typeof params.type === 'string' && params.type ? { type: params.type } : {}),
    };

    const hasPayload = hasRecoveryPayload(merged);
    // A limpeza da URL não inicia outra tentativa depois de consumir o link.
    if (!hasPayload && lastKey.current !== null) return;
    const key = hasPayload ? JSON.stringify([merged.type, buildRecoveryPayloadKey(merged)]) : '';
    if (lastKey.current === key) return;
    lastKey.current = key;

    validation.current?.abort();
    const controller = new AbortController();
    validation.current = controller;
    if (handoffParams) clearPendingRecoveryParams();
    if (hasPayload) {
      beginPasswordRecoveryLock();
      stripRecoveryParamsFromWebUrl();
    }

    setCheckingLink(true);
    setLinkErrorMessage('');
    void validateAndPrepareRecoverySession(merged, controller)
      .then((result) => {
        if (mounted.current && validation.current === controller && !result.ok) {
          setLinkErrorMessage(result.errorMessage);
        }
      })
      .catch(() => {
        if (mounted.current && validation.current === controller) {
          setLinkErrorMessage(DEFAULT_EXPIRED_LINK_MESSAGE);
        }
      })
      .finally(() => {
        if (mounted.current && validation.current === controller) setCheckingLink(false);
      });
  }, [authReady, beginPasswordRecoveryLock, incomingUrl, params.code, params.token_hash, params.type]);

  const clearRecoveryState = useCallback(() => {
    validation.current?.abort();
    validation.current = null;
    setCheckingLink(false);
    clearPendingRecoveryParams();
    stripRecoveryParamsFromWebUrl();
  }, []);

  return {
    recoveryHandle: handle,
    checkingLink,
    linkErrorMessage,
    clearRecoveryState,
  };
}
