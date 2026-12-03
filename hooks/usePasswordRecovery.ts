import * as Linking from 'expo-linking';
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
  isPasswordRecoveryUrl,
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
  verifyCode: (input: { email: string; otp: string }) => void;
};

export function usePasswordRecovery(): UsePasswordRecoveryResult {
  const { authReady, beginPasswordRecoveryLock } = useAuth();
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

  const validate = useCallback((input: RecoveryUrlParams | { email: string; otp: string }) => {
    validation.current?.abort();
    const controller = new AbortController();
    validation.current = controller;
    beginPasswordRecoveryLock();
    setCheckingLink(true);
    setLinkErrorMessage('');
    void validateAndPrepareRecoverySession(input, controller)
      .then((result) => {
        if (mounted.current && validation.current === controller && !result.ok) {
          setLinkErrorMessage(result.errorMessage);
        }
      })
      .catch(() => {
        if (mounted.current && validation.current === controller) setLinkErrorMessage(DEFAULT_EXPIRED_LINK_MESSAGE);
      })
      .finally(() => {
        if (mounted.current && validation.current === controller) setCheckingLink(false);
      });
  }, [beginPasswordRecoveryLock]);

  useEffect(() => {
    if (!authReady) return;
    const handoffParams = peekPendingRecoveryParams();
    const url = Platform.OS === 'web' && typeof window !== 'undefined' ? window.location.href : incomingUrl;
    const merged = handoffParams ?? (isPasswordRecoveryUrl(url) ? parseRecoveryUrlParams(url) : {});

    const hasPayload = hasRecoveryPayload(merged);
    // A limpeza da URL não inicia outra tentativa depois de consumir o link.
    if (!hasPayload && lastKey.current !== null) return;
    const key = hasPayload ? JSON.stringify([merged.type, buildRecoveryPayloadKey(merged)]) : '';
    if (lastKey.current === key) return;
    lastKey.current = key;

    if (handoffParams) clearPendingRecoveryParams();
    stripRecoveryParamsFromWebUrl();
    if (hasPayload) validate(merged);
    else setCheckingLink(false);
  }, [authReady, incomingUrl, validate]);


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
    verifyCode: validate,
  };
}
