export const SUBSCRIPTION_PROVIDER_NAMES = [
  'Netflix',
  'Disney+',
  'Max',
  'Prime Video',
  'Apple TV+',
  'Globoplay',
  'Crunchyroll',
] as const;

export type SubscriptionProviderName = (typeof SUBSCRIPTION_PROVIDER_NAMES)[number];

export type StreamingPlanBillingCycle = 'monthly' | 'annual';

export type StreamingPlan = {
  id: string;
  provider: string;
  name: string;
  billingCycle: StreamingPlanBillingCycle;
  monthlyPrice: number;
  isDefault: boolean;
  sortOrder: number;
  lastVerifiedAt: string | null;
  updatedAt: string;
};

export type SubscriptionPriceMode = 'plan' | 'custom';

export type Subscription = {
  id: string;
  provider: string;
  planId?: string | null;
  planName?: string | null;
  priceMode?: SubscriptionPriceMode;
  billingCycle?: StreamingPlanBillingCycle;
  monthlyPrice: number;
  billingDay: number;
  billingMonth?: number | null;
  active: boolean;
  renewalAlert: boolean;
  alertDays: 1 | 3 | 7;
};

export type SubscriptionProvider = {
  name: string;
  color: string;
  symbol: string;
  // Caminho da logo no TMDB (lista de provedores de streaming do Brasil, /watch/providers).
  logo?: string;
};

export type ProviderDeepLinkConfig = {
  buildAppUrls: (encodedQuery: string) => string[];
  buildWebUrl: (encodedQuery: string) => string;
};
