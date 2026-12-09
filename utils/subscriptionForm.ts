import {
  SUBSCRIPTION_PROVIDER_NAMES,
  type StreamingPlanBillingCycle,
  type Subscription,
  type SubscriptionPriceMode,
} from '../types/subscription.ts';

export const MAX_SUBSCRIPTION_PRICE = 9999.99;
export const RENEWAL_ALERT_DAY_OPTIONS = [1, 3, 7] as const;
export const ALLOWED_PROVIDER_NAMES: ReadonlySet<string> = new Set(SUBSCRIPTION_PROVIDER_NAMES);
export const PLAN_ID_REGEX = /^[a-z0-9-]{1,64}$/;

export type SubscriptionFormField = 'provider' | 'planId' | 'monthlyPrice' | 'billingDay';

export type BuildValidatedSubscriptionInput = {
  id?: string;
  provider: string;
  planId?: string | null;
  planName?: string | null;
  priceMode?: SubscriptionPriceMode;
  billingCycle?: StreamingPlanBillingCycle;
  planMonthlyPrice?: number;
  monthlyPriceInput: string;
  billingDayInput: string;
  annualBillingDateInput?: string;
  active?: boolean;
  renewalAlert: boolean;
  alertDays: 1 | 3 | 7;
};

export type BuildValidatedSubscriptionResult =
  | { ok: true; subscription: Subscription }
  | { ok: false; field: SubscriptionFormField; error: string };

/**
 * Gera um identificador estável no padrão ^[a-z0-9-]{1,128}$ compatível com as constraints do banco.
 */
export function generateSubscriptionId(providerName: string): string {
  const slug =
    providerName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'sub';

  if (typeof globalThis.crypto?.randomUUID === 'function') {
    return `${slug}-${globalThis.crypto.randomUUID().slice(0, 8)}`;
  }
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const bytes = new Uint8Array(4);
    globalThis.crypto.getRandomValues(bytes);
    const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
    return `${slug}-${hex}`;
  }
  return `${slug}-${Date.now().toString(36)}`;
}

/**
 * Mantém apenas dígitos (até 2 caracteres) no campo de dia de cobrança.
 */
export function sanitizeBillingDayInput(value: string): string {
  return value.replace(/[^0-9]/g, '').slice(0, 2);
}

/**
 * Formata entrada livre de data anual para DD/MM (sem travar o backspace na barra).
 */
export function formatAnnualBillingDateInput(value: string): string {
  const digits = value.replace(/[^0-9]/g, '').slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}/${digits.slice(2)}`;
}

/**
 * Formata dia e mês numéricos como DD/MM.
 */
export function formatAnnualBillingDate(day: number, month: number): string {
  return `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')}`;
}

/**
 * Valida uma data anual DD/MM (aceita 29/02; rejeita 30/02, 31/04 e mês fora de 1..12).
 */
export function parseAnnualBillingDate(raw: string): { day: number; month: number } | null {
  const match = raw.trim().match(/^(\d{1,2})\/(\d{1,2})$/);
  if (!match) return null;

  const day = Number(match[1]);
  const month = Number(match[2]);
  if (!Number.isInteger(day) || !Number.isInteger(month) || month < 1 || month > 12 || day < 1) {
    return null;
  }

  const maxDayInMonth = new Date(2024, month, 0).getDate();
  if (day > maxDayInMonth) return null;

  return { day, month };
}

/**
 * Converte entradas monetárias em pt-BR ("39,90", "1.200,50") ou ponto decimal ("39.90").
 */
export function parseMonthlyPriceInput(raw: string): number {
  const trimmed = raw.trim().replace(/\s+/g, '');
  if (!trimmed) return Number.NaN;

  const hasComma = trimmed.includes(',');
  const hasDot = trimmed.includes('.');
  let normalized = trimmed;

  if (hasComma && hasDot) {
    normalized =
      trimmed.lastIndexOf(',') > trimmed.lastIndexOf('.')
        ? trimmed.replace(/\./g, '').replace(',', '.')
        : trimmed.replace(/,/g, '');
  } else if (hasComma) {
    normalized = trimmed.replace(',', '.');
  }

  return Number(normalized);
}

/**
 * Valida provedor, plano/valor mensal e dia de cobrança, retornando um objeto Subscription pronto para salvar.
 */
export function buildValidatedSubscription(
  input: BuildValidatedSubscriptionInput,
): BuildValidatedSubscriptionResult {
  if (!ALLOWED_PROVIDER_NAMES.has(input.provider)) {
    return {
      ok: false,
      field: 'provider',
      error: 'Selecione um serviço de streaming válido.',
    };
  }

  const normalizedPlanId = typeof input.planId === 'string' && input.planId.trim() ? input.planId.trim() : null;
  const priceMode: SubscriptionPriceMode = input.priceMode ?? (normalizedPlanId ? 'plan' : 'custom');

  if (normalizedPlanId !== null && !PLAN_ID_REGEX.test(normalizedPlanId)) {
    return {
      ok: false,
      field: 'planId',
      error: 'Selecione um plano válido.',
    };
  }

  let resolvedPrice: number;
  if (priceMode === 'plan') {
    if (!normalizedPlanId) {
      return {
        ok: false,
        field: 'planId',
        error: 'Selecione um plano do streaming ou informe um valor personalizado.',
      };
    }
    const candidatePrice =
      typeof input.planMonthlyPrice === 'number' && Number.isFinite(input.planMonthlyPrice)
        ? input.planMonthlyPrice
        : parseMonthlyPriceInput(input.monthlyPriceInput);
    if (!Number.isFinite(candidatePrice) || candidatePrice <= 0 || candidatePrice > MAX_SUBSCRIPTION_PRICE) {
      return {
        ok: false,
        field: 'planId',
        error: 'Não foi possível validar o valor do plano selecionado.',
      };
    }
    resolvedPrice = candidatePrice;
  } else {
    const parsedPrice = parseMonthlyPriceInput(input.monthlyPriceInput);
    if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > MAX_SUBSCRIPTION_PRICE) {
      return {
        ok: false,
        field: 'monthlyPrice',
        error: 'Informe um valor mensal válido (entre R$ 0,01 e R$ 9.999,99).',
      };
    }
    resolvedPrice = parsedPrice;
  }

  const effectiveBillingCycle: StreamingPlanBillingCycle =
    priceMode === 'plan' && input.billingCycle === 'annual' ? 'annual' : 'monthly';

  let parsedDay: number;
  let parsedMonth: number | null = null;
  if (effectiveBillingCycle === 'annual') {
    const parsedAnnual = parseAnnualBillingDate(input.annualBillingDateInput ?? '');
    if (!parsedAnnual) {
      return {
        ok: false,
        field: 'billingDay',
        error: 'Informe a data da renovação anual no formato DD/MM (ex.: 18/03).',
      };
    }
    parsedDay = parsedAnnual.day;
    parsedMonth = parsedAnnual.month;
  } else {
    const trimmedDay = input.billingDayInput.trim();
    parsedDay = trimmedDay ? Number(trimmedDay) : Number.NaN;
    if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
      return {
        ok: false,
        field: 'billingDay',
        error: 'O dia de cobrança deve estar entre 1 e 31.',
      };
    }
  }

  const normalizedPlanName =
    priceMode === 'plan' && typeof input.planName === 'string' && input.planName.trim()
      ? input.planName.trim()
      : null;

  return {
    ok: true,
    subscription: {
      id: input.id ?? generateSubscriptionId(input.provider),
      provider: input.provider,
      ...(normalizedPlanId ? { planId: normalizedPlanId } : { planId: null }),
      ...(normalizedPlanName ? { planName: normalizedPlanName } : { planName: null }),
      priceMode,
      billingCycle: effectiveBillingCycle,
      monthlyPrice: Number(resolvedPrice.toFixed(2)),
      billingDay: parsedDay,
      billingMonth: parsedMonth,
      active: input.active ?? true,
      renewalAlert: input.renewalAlert,
      alertDays: input.alertDays,
    },
  };
}
