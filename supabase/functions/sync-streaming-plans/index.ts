import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

export type ParsedPlanPrice = {
  id: string;
  monthlyPrice: number;
};

type ProviderSyncSource = {
  provider: string;
  url: string;
  parse: (html: string) => ParsedPlanPrice[];
};

type ExistingPlanRow = {
  id: string;
  provider: string;
  monthly_price: number | string;
};

type SyncProviderReport = {
  provider: string;
  status: 'ok' | 'unchanged' | 'curated' | 'error';
  checkedPlans: number;
  updatedPlans: { id: string; previousPrice: number; newPrice: number }[];
  error?: string;
};

const REQUEST_TIMEOUT_MS = 12_000;
const MIN_SANE_PRICE = 5;
const MAX_SANE_PRICE = 500;

export function stripHtmlToText(html: string): string {
  return html
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseBrlPrice(raw: string): number | null {
  const cleaned = raw.trim().replace(/\s+/g, '');
  if (!cleaned) return null;

  let normalized = cleaned;
  if (cleaned.includes(',') && cleaned.includes('.')) {
    normalized =
      cleaned.lastIndexOf(',') > cleaned.lastIndexOf('.')
        ? cleaned.replace(/\./g, '').replace(',', '.')
        : cleaned.replace(/,/g, '');
  } else if (cleaned.includes(',')) {
    normalized = cleaned.replace(',', '.');
  }

  const value = Number(normalized);
  if (!Number.isFinite(value) || value < MIN_SANE_PRICE || value > MAX_SANE_PRICE) {
    return null;
  }
  return Number(value.toFixed(2));
}

export function parseNetflixHelpHtml(html: string): ParsedPlanPrice[] {
  const text = stripHtmlToText(html);
  const adsMatch = text.match(/Padr[aã]o com an[uú]ncios\s*:\s*R\$\s*(\d{1,3}(?:[.,]\d{2}))\s*\/\s*m[eê]s/i);
  const stdMatch = text.match(/(?:^|[\s.])Padr[aã]o\s*:\s*R\$\s*(\d{1,3}(?:[.,]\d{2}))\s*\/\s*m[eê]s/i);
  const premMatch = text.match(/Premium\s*:\s*R\$\s*(\d{1,3}(?:[.,]\d{2}))\s*\/\s*m[eê]s/i);

  const ads = adsMatch ? parseBrlPrice(adsMatch[1]) : null;
  const std = stdMatch ? parseBrlPrice(stdMatch[1]) : null;
  const prem = premMatch ? parseBrlPrice(premMatch[1]) : null;

  if (ads === null || std === null || prem === null) return [];
  if (!(ads < std && std < prem)) return [];

  return [
    { id: 'netflix-padrao-anuncios', monthlyPrice: ads },
    { id: 'netflix-padrao', monthlyPrice: std },
    { id: 'netflix-premium', monthlyPrice: prem },
  ];
}

export function parseDisneyPlusHtml(html: string): ParsedPlanPrice[] {
  const text = stripHtmlToText(html);
  const tableMatch = text.match(
    /Premium\s+Padr[aã]o\s+Padr[aã]o com an[uú]ncios\s+R\$\s*(\d{1,3}[.,]\d{2})\s*\/\s*m[eê]s[^R]*R\$\s*(\d{1,3}[.,]\d{2})\s*\/\s*m[eê]s[^R]*R\$\s*(\d{1,3}[.,]\d{2})\s*\/\s*m[eê]s/i,
  );
  if (!tableMatch) return [];

  const prem = parseBrlPrice(tableMatch[1]);
  const std = parseBrlPrice(tableMatch[2]);
  const ads = parseBrlPrice(tableMatch[3]);

  if (ads === null || std === null || prem === null) return [];
  if (!(ads < std && std < prem)) return [];

  const results: ParsedPlanPrice[] = [
    { id: 'disney-padrao-anuncios', monthlyPrice: ads },
    { id: 'disney-padrao', monthlyPrice: std },
    { id: 'disney-premium', monthlyPrice: prem },
  ];

  const annualMatch = text.match(
    /Plano anual[\s\S]{0,160}?R\$\s*(\d{1,3}[.,]\d{2})\s*\/\s*m[eê]s[\s\S]{0,120}?R\$\s*(\d{1,3}[.,]\d{2})\s*\/\s*m[eê]s/i,
  );
  if (annualMatch) {
    const premAnnual = parseBrlPrice(annualMatch[1]);
    const stdAnnual = parseBrlPrice(annualMatch[2]);
    if (
      stdAnnual !== null &&
      premAnnual !== null &&
      stdAnnual < premAnnual &&
      stdAnnual < std &&
      premAnnual < prem
    ) {
      results.push({ id: 'disney-padrao-anual', monthlyPrice: stdAnnual });
      results.push({ id: 'disney-premium-anual', monthlyPrice: premAnnual });
    }
  }

  return results;
}

export function parseMaxHtml(html: string): ParsedPlanPrice[] {
  const cardRegex =
    /"productName":\{"richTextHtml":"[^"]*","plainText":"([^"]+)"\},"price":\{"format":"[^"]*","currencyCode":"BRL","amount":\{"richTextHtml":"[^"]*","plainText":"(\d{1,3}[.,]\d{2})"\}[\s\S]{0,450}?"pricePlan":\{"id":"[^"]+"\}/g;

  const byId = new Map<string, number>();
  for (const match of html.matchAll(cardRegex)) {
    const block = match[0];
    const name = match[1].trim().toLowerCase();
    const price = parseBrlPrice(match[2]);
    if (price === null) continue;

    const isAnnual = /"plainText":"12x"|Pre[çc]o anual total/i.test(block);
    let planId: string | null = null;
    if (name.includes('básico') || name.includes('basico')) {
      planId = isAnnual ? 'max-basico-anuncios-anual' : 'max-basico-anuncios';
    } else if (name === 'standard') {
      planId = isAnnual ? 'max-standard-anual' : 'max-standard';
    } else if (name === 'platinum') {
      planId = isAnnual ? 'max-platinum-anual' : 'max-platinum';
    }

    if (planId && !byId.has(planId)) {
      byId.set(planId, price);
    }
  }

  const ads = byId.get('max-basico-anuncios');
  const std = byId.get('max-standard');
  const prem = byId.get('max-platinum');
  if (ads === undefined || std === undefined || prem === undefined) return [];
  if (!(ads < std && std < prem)) return [];

  return Array.from(byId, ([id, monthlyPrice]) => ({ id, monthlyPrice }));
}

export function parsePrimeVideoHtml(html: string): ParsedPlanPrice[] {
  const text = stripHtmlToText(html);
  const monthlyMatch =
    text.match(/Plano mensal\s*R\$\s*(\d{1,3}[.,]\d{2})\s*por m[eê]s/i) ??
    text.match(/custar[aá]\s*R\$\s*(\d{1,3}[.,]\d{2})\s*\/\s*m[eê]s/i);
  const annualInstallmentMatch = text.match(/12x de\s*R\$\s*(\d{1,3}[.,]\d{2})/i);
  const annualTotalMatch = text.match(/Plano anual\s*R\$\s*(\d{1,3}[.,]\d{2})\s*por ano/i);

  const monthly = monthlyMatch ? parseBrlPrice(monthlyMatch[1]) : null;
  let annual = annualInstallmentMatch ? parseBrlPrice(annualInstallmentMatch[1]) : null;
  if (annual === null && annualTotalMatch) {
    const total = parseBrlPrice(annualTotalMatch[1]);
    if (total !== null) {
      annual = Number((total / 12).toFixed(2));
    }
  }

  if (monthly === null) return [];
  const results: ParsedPlanPrice[] = [{ id: 'prime-mensal', monthlyPrice: monthly }];
  if (annual !== null && annual < monthly) {
    results.push({ id: 'prime-anual', monthlyPrice: annual });
  }
  return results;
}

export function parseAppleTvHtml(html: string): ParsedPlanPrice[] {
  const text = stripHtmlToText(html);
  const tvMatch =
    text.match(/Assine o Apple\s+TV\+?\s+por apenas\s*R\$\s*(\d{1,3}[.,]\d{2})\s*por m[eê]s/i) ??
    text.match(/assinatura mensal custa apenas\s*R\$\s*(\d{1,3}[.,]\d{2})\s*por m[eê]s/i);

  const appleTvPrice = tvMatch ? parseBrlPrice(tvMatch[1]) : null;
  if (appleTvPrice === null) return [];

  const results: ParsedPlanPrice[] = [{ id: 'apple-tv-mensal', monthlyPrice: appleTvPrice }];
  const oneMatch = text.match(
    /R\$\s*(\d{1,3}[.,]\d{2})\s*ou\s*R\$\s*(\d{1,3}[.,]\d{2}),\s*ou\s*R\$\s*\d{1,3}[.,]\d{2}\s*por m[eê]s/i,
  );
  if (oneMatch) {
    const individual = parseBrlPrice(oneMatch[1]);
    const familiar = parseBrlPrice(oneMatch[2]);
    if (
      individual !== null &&
      familiar !== null &&
      appleTvPrice < individual &&
      individual < familiar
    ) {
      results.push({ id: 'apple-one-individual', monthlyPrice: individual });
      results.push({ id: 'apple-one-familiar', monthlyPrice: familiar });
    }
  }

  return results;
}

const LIVE_SOURCES: ProviderSyncSource[] = [
  { provider: 'Netflix', url: 'https://help.netflix.com/pt/node/24926', parse: parseNetflixHelpHtml },
  { provider: 'Disney+', url: 'https://www.disneyplus.com/pt-br', parse: parseDisneyPlusHtml },
  { provider: 'Max', url: 'https://www.hbomax.com/br/pt', parse: parseMaxHtml },
  { provider: 'Prime Video', url: 'https://www.amazon.com.br/prime', parse: parsePrimeVideoHtml },
  { provider: 'Apple TV+', url: 'https://www.apple.com/br/apple-tv/', parse: parseAppleTvHtml },
];

function jsonResponse(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

function resolveSecretKey(): string {
  if (typeof Deno === 'undefined') return '';
  const direct =
    Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')?.trim() ??
    Deno.env.get('SUPABASE_SECRET_KEY')?.trim();
  if (direct) return direct;

  const rawJson = Deno.env.get('SUPABASE_SECRET_KEYS')?.trim();
  if (rawJson) {
    try {
      const parsed: unknown = JSON.parse(rawJson);
      if (isJsonObject(parsed)) {
        if (typeof parsed.default === 'string' && parsed.default.trim()) {
          return parsed.default.trim();
        }
        for (const value of Object.values(parsed)) {
          if (typeof value === 'string' && value.trim()) return value.trim();
        }
      }
    } catch {
      // Ignora JSON inválido de SUPABASE_SECRET_KEYS
    }
  }
  return '';
}

async function authorizeRequest(
  req: Request,
  adminClient: SupabaseClient,
  secretKey: string,
): Promise<boolean> {
  const authHeader = req.headers.get('authorization')?.trim() ?? '';
  if (authHeader.toLowerCase().startsWith('bearer ') && secretKey) {
    const bearerToken = authHeader.slice(7).trim();
    if (bearerToken && constantTimeEqual(bearerToken, secretKey)) {
      return true;
    }
  }

  const syncSecret = req.headers.get('x-sync-secret')?.trim() ?? '';
  if (!syncSecret) return false;

  const { data, error } = await adminClient.rpc('verify_catalog_sync_secret', {
    p_token: syncSecret,
  });
  return !error && data === true;
}

async function fetchHtml(url: string): Promise<string> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const response = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; NextWatchMonitor/1.0)',
        'Accept-Language': 'pt-BR,pt;q=0.9',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} from ${url}`);
    }
    return await response.text();
  } finally {
    clearTimeout(timer);
  }
}

async function applyParsedPrices(
  client: SupabaseClient,
  provider: string,
  parsed: ParsedPlanPrice[],
  existingById: Map<string, ExistingPlanRow>,
  nowIso: string,
): Promise<{
  checkedPlans: number;
  updatedPlans: { id: string; previousPrice: number; newPrice: number }[];
}> {
  const updatedPlans: { id: string; previousPrice: number; newPrice: number }[] = [];
  let checkedPlans = 0;

  for (const item of parsed) {
    const existing = existingById.get(item.id);
    if (!existing || existing.provider !== provider) continue;

    checkedPlans += 1;
    const previousPrice = Number(existing.monthly_price);
    const changed = !Number.isFinite(previousPrice) || Math.abs(previousPrice - item.monthlyPrice) >= 0.01;

    const { error } = await client
      .from('streaming_plans')
      .update({
        ...(changed ? { monthly_price: item.monthlyPrice } : {}),
        last_verified_at: nowIso,
        updated_at: nowIso,
      })
      .eq('id', item.id)
      .eq('provider', provider);

    if (error) {
      throw new Error(`Failed updating plan ${item.id}: ${error.message}`);
    }

    if (changed) {
      updatedPlans.push({
        id: item.id,
        previousPrice: Number.isFinite(previousPrice) ? previousPrice : 0,
        newPrice: item.monthlyPrice,
      });
    }
  }

  return { checkedPlans, updatedPlans };
}

async function fetchExternalFeedByProvider(feedUrl: string): Promise<Map<string, ParsedPlanPrice[]>> {
  const byProvider = new Map<string, ParsedPlanPrice[]>();
  if (!feedUrl) return byProvider;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(feedUrl, {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return byProvider;
    const json: unknown = await res.json();
    if (!isJsonObject(json) || !Array.isArray(json.plans)) return byProvider;

    for (const entry of json.plans) {
      if (!isJsonObject(entry)) continue;
      const provider = typeof entry.provider === 'string' ? entry.provider.trim() : '';
      const id = typeof entry.id === 'string' ? entry.id.trim() : '';
      const monthlyPrice = Number(entry.monthlyPrice);
      if (!provider || !id || !Number.isFinite(monthlyPrice) || monthlyPrice < MIN_SANE_PRICE || monthlyPrice > MAX_SANE_PRICE) {
        continue;
      }
      const list = byProvider.get(provider) ?? [];
      list.push({ id, monthlyPrice: Number(monthlyPrice.toFixed(2)) });
      byProvider.set(provider, list);
    }
  } catch {
    // Feed externo opcional; falhas não bloqueiam a coleta direta.
  } finally {
    clearTimeout(timer);
  }
  return byProvider;
}

if (typeof Deno !== 'undefined') {
  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')?.trim() ?? '';
  const SECRET_KEY = resolveSecretKey();
  const STREAMING_PLANS_FEED_URL = Deno.env.get('STREAMING_PLANS_FEED_URL')?.trim() ?? '';

  const adminClient: SupabaseClient | null =
    SUPABASE_URL && SECRET_KEY
      ? createClient(SUPABASE_URL, SECRET_KEY, {
          auth: { persistSession: false, autoRefreshToken: false },
        })
      : null;

  Deno.serve(async (req: Request) => {
    if (req.method !== 'POST') {
      return jsonResponse({ error: 'Method not allowed' }, 405);
    }
    if (!SUPABASE_URL || !SECRET_KEY || !adminClient) {
      return jsonResponse({ error: 'Server configuration missing' }, 500);
    }
    if (!(await authorizeRequest(req, adminClient, SECRET_KEY))) {
      return jsonResponse({ error: 'Unauthorized' }, 401);
    }

    let requestedProvider: string | null = null;
    try {
      const rawText = await req.text();
      if (rawText.trim()) {
        const parsedBody: unknown = JSON.parse(rawText);
        if (isJsonObject(parsedBody) && typeof parsedBody.provider === 'string' && parsedBody.provider.trim()) {
          requestedProvider = parsedBody.provider.trim();
        }
      }
    } catch {
      return jsonResponse({ error: 'Invalid JSON body' }, 400);
    }

    const { data: existingRows, error: loadError } = await adminClient
      .from('streaming_plans')
      .select('id, provider, monthly_price')
      .eq('is_active', true);

    if (loadError || !Array.isArray(existingRows)) {
      return jsonResponse({ error: loadError?.message ?? 'Failed loading streaming_plans' }, 500);
    }

    const existingById = new Map<string, ExistingPlanRow>();
    for (const row of existingRows as ExistingPlanRow[]) {
      existingById.set(row.id, row);
    }

    const nowIso = new Date().toISOString();
    const feedByProvider = await fetchExternalFeedByProvider(STREAMING_PLANS_FEED_URL);
    const targets = requestedProvider
      ? LIVE_SOURCES.filter((item) => item.provider === requestedProvider)
      : LIVE_SOURCES;

    const reports: SyncProviderReport[] = await Promise.all(
      targets.map(async (source): Promise<SyncProviderReport> => {
        try {
          const html = await fetchHtml(source.url);
          const parsed = source.parse(html);
          if (parsed.length === 0) {
            throw new Error(`No valid BRL plan prices matched at ${source.url}`);
          }

          const { checkedPlans, updatedPlans } = await applyParsedPrices(
            adminClient,
            source.provider,
            parsed,
            existingById,
            nowIso,
          );
          if (checkedPlans === 0) {
            throw new Error(`Matched plans did not match active rows for ${source.provider}`);
          }

          const status: 'ok' | 'unchanged' = updatedPlans.length > 0 ? 'ok' : 'unchanged';
          await adminClient.from('streaming_plan_sync_state').upsert({
            provider: source.provider,
            source_mode: 'live',
            source_url: source.url,
            status,
            last_checked_at: nowIso,
            ...(updatedPlans.length > 0 ? { last_changed_at: nowIso } : {}),
            last_error: null,
            updated_at: nowIso,
          });

          return { provider: source.provider, status, checkedPlans, updatedPlans };
        } catch (err) {
          const message = (err instanceof Error ? err.message : 'Unknown error').slice(0, 500);
          await adminClient.from('streaming_plan_sync_state').upsert({
            provider: source.provider,
            source_mode: 'live',
            source_url: source.url,
            status: 'error',
            last_checked_at: nowIso,
            last_error: message,
            updated_at: nowIso,
          });
          return {
            provider: source.provider,
            status: 'error',
            checkedPlans: 0,
            updatedPlans: [],
            error: message,
          };
        }
      }),
    );

    for (const curatedProvider of ['Globoplay', 'Crunchyroll']) {
      if (requestedProvider && requestedProvider !== curatedProvider) continue;
      const feedPlans = feedByProvider.get(curatedProvider);
      if (feedPlans && feedPlans.length > 0) {
        try {
          const { checkedPlans, updatedPlans } = await applyParsedPrices(
            adminClient,
            curatedProvider,
            feedPlans,
            existingById,
            nowIso,
          );
          const status: 'ok' | 'unchanged' = updatedPlans.length > 0 ? 'ok' : 'unchanged';
          await adminClient.from('streaming_plan_sync_state').upsert({
            provider: curatedProvider,
            source_mode: 'live',
            status,
            last_checked_at: nowIso,
            ...(updatedPlans.length > 0 ? { last_changed_at: nowIso } : {}),
            last_error: null,
            updated_at: nowIso,
          });
          reports.push({ provider: curatedProvider, status, checkedPlans, updatedPlans });
          continue;
        } catch (err) {
          const message = (err instanceof Error ? err.message : 'Feed sync error').slice(0, 500);
          reports.push({
            provider: curatedProvider,
            status: 'error',
            checkedPlans: 0,
            updatedPlans: [],
            error: message,
          });
          continue;
        }
      }

      await adminClient
        .from('streaming_plan_sync_state')
        .update({
          status: 'curated',
          last_checked_at: nowIso,
          last_error: null,
          updated_at: nowIso,
        })
        .eq('provider', curatedProvider);
      reports.push({
        provider: curatedProvider,
        status: 'curated',
        checkedPlans: 0,
        updatedPlans: [],
      });
    }

    return jsonResponse({ checkedAt: nowIso, reports }, 200);
  });
}
