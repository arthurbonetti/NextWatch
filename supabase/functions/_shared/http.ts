export const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Expose-Headers': 'X-Cache, Cache-Control, Retry-After',
};

export function jsonResponse(
  body: unknown,
  status: number,
  extraHeaders: Record<string, string> = {},
): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json',
      ...extraHeaders,
    },
  });
}

export function isJsonObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export async function readJsonBody(
  req: Request,
  maxBytes: number,
): Promise<{ value: unknown } | { status: 400 | 413 }> {
  if (Number(req.headers.get('content-length')) > maxBytes) return { status: 413 };

  const reader = req.body?.getReader();
  if (!reader) return { status: 400 };

  const buffer = new Uint8Array(maxBytes);
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value.byteLength > maxBytes - size) {
        void reader.cancel().catch(() => {});
        return { status: 413 };
      }
      buffer.set(value, size);
      size += value.byteLength;
    }
    const json = new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, size));
    return { value: JSON.parse(json) };
  } catch {
    return { status: 400 };
  } finally {
    reader.releaseLock();
  }
}
