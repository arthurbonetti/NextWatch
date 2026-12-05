import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import { isJsonObject } from '../_shared/http.ts';

const MAX_JWT_LENGTH = 8192;
const MAX_JWT_SUB_LENGTH = 128;
const NBF_CLOCK_SKEW_MS = 30_000;

function extractBearerToken(req: Request): string | null {
  const authHeader = req.headers.get('authorization')?.trim();
  if (!authHeader) return null;
  const match = /^Bearer\s+(\S+)$/i.exec(authHeader);
  if (!match) return null;
  const token = match[1];
  if (!token || token.length > MAX_JWT_LENGTH) return null;
  const segments = token.split('.');
  if (segments.length !== 3 || segments.some((segment) => segment.length === 0)) {
    return null;
  }
  return token;
}

function decodeJwtPayload(token: string): Record<string, unknown> | null {
  try {
    const [, rawPayload] = token.split('.');
    if (!rawPayload) return null;
    const base64 = rawPayload.replace(/-/g, '+').replace(/_/g, '/');
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), '=');
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    const decoded = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    const parsed: unknown = JSON.parse(decoded);
    return isJsonObject(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function hasValidClaims(
  claims: Record<string, unknown>,
  expectedAuthIssuer: string,
): claims is Record<string, unknown> & { sub: string } {
  const nowMs = Date.now();
  const exp = claims.exp;
  if (typeof exp !== 'number' || !Number.isFinite(exp) || exp * 1000 <= nowMs) {
    return false;
  }

  if (claims.nbf !== undefined) {
    if (typeof claims.nbf !== 'number' || !Number.isFinite(claims.nbf) || claims.nbf * 1000 > nowMs + NBF_CLOCK_SKEW_MS) {
      return false;
    }
  }

  if (claims.iss !== expectedAuthIssuer) {
    return false;
  }

  if (claims.role !== 'authenticated') {
    return false;
  }

  if (claims.aud !== undefined) {
    const audValid =
      claims.aud === 'authenticated' ||
      (Array.isArray(claims.aud) && claims.aud.includes('authenticated'));
    if (!audValid) return false;
  }

  if (typeof claims.sub !== 'string' || claims.sub.trim().length === 0 || claims.sub.length > MAX_JWT_SUB_LENGTH) {
    return false;
  }

  return true;
}

export async function verifySessionJwt(
  req: Request,
  supabaseUrl: string,
  adminClient: SupabaseClient | null,
): Promise<{ userId: string; token: string } | null> {
  const expectedAuthIssuer = supabaseUrl ? `${supabaseUrl}/auth/v1` : '';
  if (!expectedAuthIssuer) return null;

  const token = extractBearerToken(req);
  if (!token) return null;

  const unverifiedPayload = decodeJwtPayload(token);
  if (!unverifiedPayload || !hasValidClaims(unverifiedPayload, expectedAuthIssuer)) {
    return null;
  }

  const fallbackApiKey = req.headers.get('apikey')?.trim() ?? '';
  const authClient =
    adminClient ??
    (fallbackApiKey
      ? createClient(supabaseUrl, fallbackApiKey, {
          auth: {
            persistSession: false,
            autoRefreshToken: false,
          },
        })
      : null);

  if (!authClient) return null;

  try {
    const { data, error } = await authClient.auth.getClaims(token);
    if (error || !data?.claims || !isJsonObject(data.claims)) {
      return null;
    }
    if (!hasValidClaims(data.claims, expectedAuthIssuer)) {
      return null;
    }
    return { userId: data.claims.sub, token };
  } catch {
    return null;
  }
}
