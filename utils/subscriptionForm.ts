import { SUBSCRIPTION_PROVIDER_NAMES, type Subscription } from '../types/subscription.ts';

export const MAX_SUBSCRIPTION_PRICE = 9999.99;
export const RENEWAL_ALERT_DAY_OPTIONS = [1, 3, 7] as const;
export const ALLOWED_PROVIDER_NAMES: ReadonlySet<string> = new Set(SUBSCRIPTION_PROVIDER_NAMES);

export type SubscriptionFormField = 'provider' | 'monthlyPrice' | 'billingDay';

export type BuildValidatedSubscriptionInput = {
  id?: string;
  provider: string;
  monthlyPriceInput: string;
  billingDayInput: string;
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
 * Valida provedor, valor mensal e dia de cobrança, retornando um objeto Subscription pronto para salvar.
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

  const parsedPrice = parseMonthlyPriceInput(input.monthlyPriceInput);
  if (!Number.isFinite(parsedPrice) || parsedPrice <= 0 || parsedPrice > MAX_SUBSCRIPTION_PRICE) {
    return {
      ok: false,
      field: 'monthlyPrice',
      error: 'Informe um valor mensal válido (entre R$ 0,01 e R$ 9.999,99).',
    };
  }

  const trimmedDay = input.billingDayInput.trim();
  const parsedDay = trimmedDay ? Number(trimmedDay) : Number.NaN;
  if (!Number.isInteger(parsedDay) || parsedDay < 1 || parsedDay > 31) {
    return {
      ok: false,
      field: 'billingDay',
      error: 'O dia de cobrança deve estar entre 1 e 31.',
    };
  }

  return {
    ok: true,
    subscription: {
      id: input.id ?? generateSubscriptionId(input.provider),
      provider: input.provider,
      monthlyPrice: Number(parsedPrice.toFixed(2)),
      billingDay: parsedDay,
      active: input.active ?? true,
      renewalAlert: input.renewalAlert,
      alertDays: input.alertDays,
    },
  };
}
