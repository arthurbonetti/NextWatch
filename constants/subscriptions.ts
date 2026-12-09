import { Platform } from 'react-native';

import type {
  ProviderDeepLinkConfig,
  StreamingPlan,
  SubscriptionProvider,
} from '@/types/subscription';

export const SUBSCRIPTION_PROVIDERS: SubscriptionProvider[] = [
  { name: 'Netflix', color: '#e50914', symbol: 'N', logo: '/rK1KljqmbvO9HQa1PBFLILWah72.png' },
  { name: 'Disney+', color: '#113ccf', symbol: 'D', logo: '/5eZ872CghnHFLB1j8grszbrx0dx.png' },
  { name: 'Max', color: '#5736c9', symbol: 'M', logo: '/skypuy7SXuugIQeYg0IglmzoKaS.png' },
  { name: 'Prime Video', color: '#1679a9', symbol: 'P', logo: '/gMZdpavHmxFNnLpMHwVxfqeux2g.png' },
  { name: 'Apple TV+', color: '#30343a', symbol: 'A', logo: '/9icYBfYFcwgCbky5VdGUIKJ4C5i.png' },
  { name: 'Globoplay', color: '#ed1c24', symbol: 'G', logo: '/9A6Oxd3F7iXm7mds7CxYOBicojs.png' },
  { name: 'Crunchyroll', color: '#f47521', symbol: 'C', logo: '/fzN5Jok5Ig1eJ7gyNGoMhnLSCfh.jpg' },
];

export const PROVIDER_DEEP_LINKS: Record<string, ProviderDeepLinkConfig> = {
  Netflix: {
    buildAppUrls: (q) => (q ? [`nflx://www.netflix.com/search?q=${q}`] : ['nflx://www.netflix.com']),
    buildWebUrl: (q) => (q ? `https://www.netflix.com/search?q=${q}` : 'https://www.netflix.com'),
  },
  'Disney+': {
    buildAppUrls: (q) => (q ? [] : ['disneyplus://']),
    buildWebUrl: (q) => (q ? 'https://www.disneyplus.com/search' : 'https://www.disneyplus.com'),
  },
  Max: {
    buildAppUrls: (q) => (q ? [] : ['max://', 'hbomax://']),
    buildWebUrl: (q) => (q ? 'https://play.max.com/search' : 'https://play.max.com'),
  },
  'Prime Video': {
    buildAppUrls: (q) =>
      q ? [] : Platform.OS === 'ios' ? ['aiv://', 'primevideo://'] : ['primevideo://', 'aiv://', 'amzn://'],
    buildWebUrl: (q) =>
      q ? `https://www.primevideo.com/search/ref=atv_nb_sr?phrase=${q}` : 'https://www.primevideo.com',
  },
  'Apple TV+': {
    buildAppUrls: (q) => (q ? [] : Platform.OS === 'ios' ? ['videos://'] : []),
    buildWebUrl: (q) => (q ? `https://tv.apple.com/br/search?term=${q}` : 'https://tv.apple.com/br'),
  },
  Globoplay: {
    buildAppUrls: (q) => (q ? [] : ['globoplay://', 'globoplay-gcom://']),
    buildWebUrl: (q) => (q ? `https://globoplay.globo.com/busca/?q=${q}` : 'https://globoplay.globo.com'),
  },
  Crunchyroll: {
    buildAppUrls: (q) => (q ? [] : ['crunchyroll://']),
    buildWebUrl: (q) => (q ? `https://www.crunchyroll.com/search?q=${q}` : 'https://www.crunchyroll.com'),
  },
};

const SEEDED_AT = '2026-12-09T00:00:00.000Z';

function seedPlan(
  id: string,
  provider: string,
  name: string,
  monthlyPrice: number,
  sortOrder: number,
  options?: { billingCycle?: 'monthly' | 'annual'; isDefault?: boolean },
): StreamingPlan {
  return {
    id,
    provider,
    name,
    billingCycle: options?.billingCycle ?? 'monthly',
    monthlyPrice,
    isDefault: options?.isDefault ?? false,
    sortOrder,
    lastVerifiedAt: null,
    updatedAt: SEEDED_AT,
  };
}

export const FALLBACK_STREAMING_PLANS: StreamingPlan[] = [
  seedPlan('netflix-padrao-anuncios', 'Netflix', 'Padrão com anúncios', 25.9, 1),
  seedPlan('netflix-padrao', 'Netflix', 'Padrão', 51.9, 2, { isDefault: true }),
  seedPlan('netflix-premium', 'Netflix', 'Premium', 71.9, 3),

  seedPlan('disney-padrao-anuncios', 'Disney+', 'Padrão com Anúncios', 29.9, 1),
  seedPlan('disney-padrao', 'Disney+', 'Padrão', 49.9, 2, { isDefault: true }),
  seedPlan('disney-premium', 'Disney+', 'Premium', 69.9, 3),
  seedPlan('disney-padrao-anual', 'Disney+', 'Padrão Anual (12x)', 33.99, 4, { billingCycle: 'annual' }),
  seedPlan('disney-premium-anual', 'Disney+', 'Premium Anual (12x)', 48.99, 5, { billingCycle: 'annual' }),

  seedPlan('max-basico-anuncios', 'Max', 'Básico com Anúncios', 29.9, 1),
  seedPlan('max-standard', 'Max', 'Standard', 44.9, 2, { isDefault: true }),
  seedPlan('max-platinum', 'Max', 'Platinum', 55.9, 3),
  seedPlan('max-basico-anuncios-anual', 'Max', 'Básico com Anúncios Anual (12x)', 22.9, 4, { billingCycle: 'annual' }),
  seedPlan('max-standard-anual', 'Max', 'Standard Anual (12x)', 34.9, 5, { billingCycle: 'annual' }),
  seedPlan('max-platinum-anual', 'Max', 'Platinum Anual (12x)', 44.9, 6, { billingCycle: 'annual' }),

  seedPlan('prime-mensal', 'Prime Video', 'Amazon Prime Mensal', 19.9, 1, { isDefault: true }),
  seedPlan('prime-anual', 'Prime Video', 'Amazon Prime Anual (12x)', 13.9, 2, { billingCycle: 'annual' }),

  seedPlan('apple-tv-mensal', 'Apple TV+', 'Mensal', 34.9, 1, { isDefault: true }),
  seedPlan('apple-tv-anual', 'Apple TV+', 'Anual', 23.25, 2, { billingCycle: 'annual' }),
  seedPlan('apple-one-individual', 'Apple TV+', 'Apple One Individual', 47.9, 3),
  seedPlan('apple-one-familiar', 'Apple TV+', 'Apple One Familiar', 64.9, 4),

  seedPlan('globoplay-padrao-anuncios', 'Globoplay', 'Padrão com Anúncios', 29.9, 1, { isDefault: true }),
  seedPlan('globoplay-padrao-anual', 'Globoplay', 'Padrão Anual (12x)', 19.9, 2, { billingCycle: 'annual' }),
  seedPlan('globoplay-premium', 'Globoplay', 'Premium', 39.9, 3),
  seedPlan('globoplay-premium-anual', 'Globoplay', 'Premium Anual (12x)', 24.9, 4, { billingCycle: 'annual' }),

  seedPlan('crunchyroll-fan', 'Crunchyroll', 'Fan', 19.9, 1, { isDefault: true }),
  seedPlan('crunchyroll-mega-fan', 'Crunchyroll', 'Mega Fan', 24.9, 2),
  seedPlan('crunchyroll-fan-anual', 'Crunchyroll', 'Fan Anual', 11.91, 3, { billingCycle: 'annual' }),
  seedPlan('crunchyroll-mega-fan-anual', 'Crunchyroll', 'Mega Fan Anual', 14.91, 4, { billingCycle: 'annual' }),
];

export function getDefaultPlanForProvider(
  provider: string,
  plans: readonly StreamingPlan[] = FALLBACK_STREAMING_PLANS,
): StreamingPlan | undefined {
  const providerPlans = plans.filter((plan) => plan.provider === provider);
  return providerPlans.find((plan) => plan.isDefault) ?? providerPlans[0];
}
