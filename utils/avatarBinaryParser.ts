export const AVATAR_HEADER_PEEK_BYTES = 12;

export type AllowedAvatarMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
export type AllowedAvatarExtension = 'jpg' | 'png' | 'webp';

const BASE64_ALPHABET =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

function stripBase64DataPrefix(rawBase64: string): string {
  return rawBase64.replace(/^data:[^;]+;base64,/i, '');
}

function fallbackDecodeBase64(cleaned: string): Uint8Array {
  const normalized = cleaned.replace(/=+$/, '');
  const outputLength = Math.floor((normalized.length * 3) / 4);
  const bytes = new Uint8Array(outputLength);
  let buffer = 0;
  let bitsCollected = 0;
  let index = 0;

  for (let i = 0; i < normalized.length; i += 1) {
    const char = normalized[i]!;
    const value = BASE64_ALPHABET.indexOf(char);
    if (value === -1) {
      throw new Error('Conteúdo base64 inválido.');
    }
    buffer = (buffer << 6) | value;
    bitsCollected += 6;
    if (bitsCollected >= 8) {
      bitsCollected -= 8;
      bytes[index++] = (buffer >> bitsCollected) & 0xff;
    }
  }

  return bytes;
}

/**
 * Calcula o tamanho em bytes de uma string base64 sem decodificar nem alocar o buffer inteiro.
 */
export function estimateBase64ByteLength(rawBase64: string): number {
  const withoutPrefix = stripBase64DataPrefix(rawBase64);
  let nonWhitespaceCount = 0;
  let paddingCount = 0;

  for (let i = 0; i < withoutPrefix.length; i += 1) {
    const code = withoutPrefix.charCodeAt(i);
    if (code === 32 || code === 9 || code === 10 || code === 13) {
      continue;
    }
    nonWhitespaceCount += 1;
    if (code === 61) {
      paddingCount += 1;
    } else if (paddingCount > 0) {
      paddingCount = 0;
    }
  }

  if (nonWhitespaceCount === 0) return 0;
  return Math.max(0, Math.floor((nonWhitespaceCount * 3) / 4) - Math.min(2, paddingCount));
}

/**
 * Decodifica apenas os primeiros bytes de uma string base64 para validar assinatura binária antes de alocar o todo.
 */
export function decodeBase64PrefixToBytes(
  rawBase64: string,
  maxBytes = AVATAR_HEADER_PEEK_BYTES,
): Uint8Array {
  if (maxBytes <= 0) return new Uint8Array(0);
  const withoutPrefix = stripBase64DataPrefix(rawBase64);
  const neededChars = Math.ceil(maxBytes / 3) * 4;
  let prefixChars = '';

  for (let i = 0; i < withoutPrefix.length && prefixChars.length < neededChars; i += 1) {
    const ch = withoutPrefix[i]!;
    if (ch === ' ' || ch === '\t' || ch === '\n' || ch === '\r') continue;
    prefixChars += ch;
  }

  if (!prefixChars) return new Uint8Array(0);
  const paddingRemainder = prefixChars.length % 4;
  if (paddingRemainder !== 0) {
    prefixChars = prefixChars.padEnd(prefixChars.length + (4 - paddingRemainder), '=');
  }

  const decoded = decodeBase64ToBytes(prefixChars);
  return decoded.length > maxBytes ? decoded.subarray(0, maxBytes) : decoded;
}

/**
 * Decodifica uma string base64 (com ou sem prefixo data URI) para bytes.
 */
export function decodeBase64ToBytes(rawBase64: string, maxBytes?: number): Uint8Array {
  if (maxBytes !== undefined && estimateBase64ByteLength(rawBase64) > maxBytes) {
    throw new Error('A imagem excede o limite de tamanho permitido.');
  }

  const withoutPrefix = stripBase64DataPrefix(rawBase64).replace(/\s+/g, '');
  if (!withoutPrefix) {
    return new Uint8Array(0);
  }

  if (typeof globalThis.atob === 'function') {
    const binary = globalThis.atob(withoutPrefix);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  return fallbackDecodeBase64(withoutPrefix);
}

/**
 * Detecta o formato real da imagem a partir dos magic bytes (JPEG, PNG ou WebP).
 */
export function detectAvatarImageFormat(
  bytes: Uint8Array,
): { contentType: AllowedAvatarMimeType; extension: AllowedAvatarExtension } | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { contentType: 'image/jpeg', extension: 'jpg' };
  }

  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { contentType: 'image/png', extension: 'png' };
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { contentType: 'image/webp', extension: 'webp' };
  }

  return null;
}

/**
 * Extrai largura e altura reais a partir dos bytes da imagem (PNG, JPEG ou WebP), retornando `null` se corrompida.
 */
export function extractAvatarImageDimensions(
  bytes: Uint8Array,
): { width: number; height: number } | null {
  const format = detectAvatarImageFormat(bytes);
  if (!format) return null;

  if (format.extension === 'png') {
    if (bytes.length < 29) return null;
    const chunkLength =
      ((bytes[8]! << 24) | (bytes[9]! << 16) | (bytes[10]! << 8) | bytes[11]!) >>> 0;
    const isIhdr =
      bytes[12] === 0x49 &&
      bytes[13] === 0x48 &&
      bytes[14] === 0x44 &&
      bytes[15] === 0x52;
    if (chunkLength !== 13 || !isIhdr) return null;
    const width =
      ((bytes[16]! << 24) | (bytes[17]! << 16) | (bytes[18]! << 8) | bytes[19]!) >>> 0;
    const height =
      ((bytes[20]! << 24) | (bytes[21]! << 16) | (bytes[22]! << 8) | bytes[23]!) >>> 0;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (format.extension === 'jpg') {
    let offset = 2;
    while (offset < bytes.length) {
      if (bytes[offset] !== 0xff) return null;
      while (offset < bytes.length && bytes[offset] === 0xff) {
        offset += 1;
      }
      if (offset >= bytes.length) return null;
      const marker = bytes[offset]!;
      offset += 1;

      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) {
        return null;
      }
      if (offset + 2 > bytes.length) return null;
      const segmentLength = (bytes[offset]! << 8) | bytes[offset + 1]!;
      if (segmentLength < 2 || offset + segmentLength > bytes.length) {
        return null;
      }

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof) {
        if (segmentLength < 7 || offset + 7 > bytes.length) return null;
        const height = (bytes[offset + 3]! << 8) | bytes[offset + 4]!;
        const width = (bytes[offset + 5]! << 8) | bytes[offset + 6]!;
        return width > 0 && height > 0 ? { width, height } : null;
      }

      offset += segmentLength;
    }
    return null;
  }

  // WebP: RIFF....WEBP + chunk VP8 / VP8L / VP8X
  if (bytes.length < 25) return null;
  const chunkTag = String.fromCharCode(bytes[12]!, bytes[13]!, bytes[14]!, bytes[15]!);

  if (chunkTag === 'VP8 ') {
    if (bytes.length < 30) return null;
    if (bytes[23] !== 0x9d || bytes[24] !== 0x01 || bytes[25] !== 0x2a) {
      return null;
    }
    const width = (bytes[26]! | (bytes[27]! << 8)) & 0x3fff;
    const height = (bytes[28]! | (bytes[29]! << 8)) & 0x3fff;
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunkTag === 'VP8L') {
    if (bytes[20] !== 0x2f) return null;
    const b0 = bytes[21]!;
    const b1 = bytes[22]!;
    const b2 = bytes[23]!;
    const b3 = bytes[24]!;
    const width = 1 + (((b1 & 0x3f) << 8) | b0);
    const height = 1 + (((b3 & 0x0f) << 10) | (b2 << 2) | ((b1 & 0xc0) >> 6));
    return width > 0 && height > 0 ? { width, height } : null;
  }

  if (chunkTag === 'VP8X') {
    if (bytes.length < 30) return null;
    const width = 1 + (bytes[24]! | (bytes[25]! << 8) | (bytes[26]! << 16));
    const height = 1 + (bytes[27]! | (bytes[28]! << 8) | (bytes[29]! << 16));
    return width > 0 && height > 0 ? { width, height } : null;
  }

  return null;
}

/**
 * Retorna um ArrayBuffer exato correspondente à fatia de bytes informada.
 */
export function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}
