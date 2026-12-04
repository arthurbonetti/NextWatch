import * as Linking from 'expo-linking';
import { Platform } from 'react-native';

import { PROVIDER_DEEP_LINKS } from '@/constants/subscriptions';
import {
  getCachedStreamingPageUrl,
  prefetchStreamingPageUrls,
  resolveStreamingPageUrl,
  type StreamingTitleTarget,
} from '@/services/streamingLinks';

export type { StreamingTitleTarget };

async function openWebDestination(url: string): Promise<void> {
  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    window.open(url, '_blank', 'noopener,noreferrer');
    return;
  }
  await Linking.openURL(url).catch(() => {});
}

export function searchWhereToWatch(title: string, year: number): Promise<void> {
  const query = encodeURIComponent(`onde assistir ${title} ${year}`);
  return openWebDestination(`https://www.google.com/search?q=${query}`);
}

export function prefetchStreamingLinks(target?: StreamingTitleTarget): void {
  if (!target?.title?.trim()) return;
  void prefetchStreamingPageUrls(target).catch(() => {});
}

function buildFallbackWebUrl(providerName: string, trimmedQuery: string): string {
  const encodedQuery = trimmedQuery ? encodeURIComponent(trimmedQuery) : '';
  const target = PROVIDER_DEEP_LINKS[providerName];
  if (target) {
    return target.buildWebUrl(encodedQuery);
  }
  return `https://www.google.com/search?q=${encodeURIComponent(
    trimmedQuery ? `${trimmedQuery} ${providerName}` : providerName,
  )}`;
}

/**
 * Abre o streaming diretamente na página da obra (App Link / Universal Link no celular e nova aba na web),
 * com fallback para busca no provedor ou app caso a página direta não esteja disponível.
 */
export async function openStreamingService(
  providerName: string,
  titleQuery?: string,
  titleTarget?: StreamingTitleTarget,
): Promise<void> {
  const trimmedQuery = (titleTarget?.title ?? titleQuery ?? '').trim();
  const effectiveTarget: StreamingTitleTarget | undefined =
    titleTarget ?? (trimmedQuery ? { title: trimmedQuery } : undefined);
  const encodedQuery = trimmedQuery ? encodeURIComponent(trimmedQuery) : '';
  const fallbackWebUrl = buildFallbackWebUrl(providerName, trimmedQuery);

  if (Platform.OS === 'web' && typeof window !== 'undefined') {
    const cachedUrl = getCachedStreamingPageUrl(providerName, effectiveTarget);
    if (cachedUrl) {
      window.open(cachedUrl, '_blank', 'noopener,noreferrer');
      return;
    }

    if (effectiveTarget) {
      // Abre a aba dentro do gesto síncrono do clique para evitar bloqueio de pop-up
      const pendingTab = window.open('', '_blank');
      const directUrl = await resolveStreamingPageUrl(providerName, effectiveTarget).catch(() => null);
      const destination = directUrl ?? fallbackWebUrl;

      if (pendingTab) {
        try {
          pendingTab.opener = null;
        } catch {
          // Alguns navegadores protegem opener como somente leitura
        }
        pendingTab.location.replace(destination);
        return;
      }

      window.open(destination, '_blank', 'noopener,noreferrer');
      return;
    }

    window.open(fallbackWebUrl, '_blank', 'noopener,noreferrer');
    return;
  }

  // Mobile (Android / iOS): URLs HTTPS oficiais acionam App Links / Universal Links direto na página da obra
  if (effectiveTarget) {
    const directUrl = await resolveStreamingPageUrl(providerName, effectiveTarget).catch(() => null);
    if (directUrl) {
      try {
        await Linking.openURL(directUrl);
        return;
      } catch {
        // Segue para fallback abaixo se o sistema falhar ao abrir a URL direta
      }
    }
  }

  const providerConfig = PROVIDER_DEEP_LINKS[providerName];
  if (providerConfig) {
    const appUrls = providerConfig.buildAppUrls(encodedQuery);
    for (const appUrl of appUrls) {
      try {
        await Linking.openURL(appUrl);
        return;
      } catch {
        // Continua para o próximo esquema ou fallback web caso o app não esteja instalado
      }
    }
  }

  await openWebDestination(fallbackWebUrl);
}
