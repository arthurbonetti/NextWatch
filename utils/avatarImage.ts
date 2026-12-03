export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_DIMENSION = 384;
export const MAX_AVATAR_ADMISSION_DIMENSION = 4096;
export const MAX_AVATAR_SOURCE_BYTES = 25 * 1024 * 1024;
export const MAX_AVATAR_SOURCE_DIMENSION = 16_384;
export const AVATAR_HEADER_PEEK_BYTES = 12;

export const AVATAR_PATH_REGEX =
  /^[0-9a-fA-F-]{36}\/avatar-[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$/;

export type AllowedAvatarMimeType = 'image/jpeg' | 'image/png' | 'image/webp';
export type AllowedAvatarExtension = 'jpg' | 'png' | 'webp';

export type AvatarAssetMetadata = {
  fileSize?: number | null;
  width?: number | null;
  height?: number | null;
  mimeType?: string | null;
};

export type AvatarReadInput = AvatarAssetMetadata & {
  uri?: string | null;
  base64?: string | null;
  file?: Blob | null;
};

const ALLOWED_AVATAR_MIME_TYPES = new Set<string>([
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
]);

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
 * Verifica se o MIME type declarado corresponde a um formato de avatar aceito.
 */
export function isAllowedAvatarMimeType(mimeType: string | null | undefined): boolean {
  if (typeof mimeType !== 'string') return false;
  return ALLOWED_AVATAR_MIME_TYPES.has(mimeType.trim().toLowerCase());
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
 * Valida metadados (tamanho, dimensões e MIME) antes de ler ou manipular o arquivo de avatar.
 */
export function validateAvatarMetadata(
  metadata: AvatarAssetMetadata,
  options?: { maxBytes?: number; maxDimension?: number; validateMimeType?: boolean },
): { ok: true } | { ok: false; error: string } {
  const maxBytes = options?.maxBytes ?? MAX_AVATAR_BYTES;
  const maxDimension = options?.maxDimension ?? MAX_AVATAR_SOURCE_DIMENSION;
  const validateMimeType = options?.validateMimeType ?? true;

  if (typeof metadata.fileSize === 'number') {
    if (!Number.isFinite(metadata.fileSize) || metadata.fileSize <= 0) {
      return { ok: false, error: 'A imagem selecionada está vazia.' };
    }
    if (metadata.fileSize > maxBytes) {
      return {
        ok: false,
        error:
          maxBytes === MAX_AVATAR_BYTES
            ? 'A imagem excede o limite de 5 MB. Escolha uma imagem menor.'
            : 'A imagem selecionada é grande demais. Escolha uma foto menor.',
      };
    }
  }

  if (typeof metadata.width === 'number') {
    if (!Number.isFinite(metadata.width) || metadata.width < 0) {
      return { ok: false, error: 'As dimensões da imagem selecionada são inválidas.' };
    }
    if (metadata.width > maxDimension) {
      return {
        ok: false,
        error: 'As dimensões da imagem excedem o limite suportado. Escolha outra foto.',
      };
    }
  }

  if (typeof metadata.height === 'number') {
    if (!Number.isFinite(metadata.height) || metadata.height < 0) {
      return { ok: false, error: 'As dimensões da imagem selecionada são inválidas.' };
    }
    if (metadata.height > maxDimension) {
      return {
        ok: false,
        error: 'As dimensões da imagem excedem o limite suportado. Escolha outra foto.',
      };
    }
  }

  if (
    validateMimeType &&
    typeof metadata.mimeType === 'string' &&
    metadata.mimeType.trim().length > 0 &&
    !isAllowedAvatarMimeType(metadata.mimeType)
  ) {
    return {
      ok: false,
      error: 'Formato não suportado. Envie uma imagem JPG, PNG ou WebP.',
    };
  }

  return { ok: true };
}

/**
 * Calcula a dimensão alvo proporcional caso a imagem exceda `maxDimension`, ou retorna `null` se já couber.
 */
export function computeAvatarResizeTarget(
  width?: number | null,
  height?: number | null,
  maxDimension = MAX_AVATAR_DIMENSION,
): { width: number; height: number } | null {
  if (
    typeof width !== 'number' ||
    typeof height !== 'number' ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return null;
  }

  if (width <= maxDimension && height <= maxDimension) {
    return null;
  }

  if (width >= height) {
    return {
      width: maxDimension,
      height: Math.max(1, Math.round((height / width) * maxDimension)),
    };
  }

  return {
    width: Math.max(1, Math.round((width / height) * maxDimension)),
    height: maxDimension,
  };
}

/**
 * Indica se o asset precisa ser redimensionado ou convertido antes do upload.
 */
export function shouldManipulateAvatarAsset(
  metadata: AvatarAssetMetadata,
  maxDimension = MAX_AVATAR_DIMENSION,
): boolean {
  if (computeAvatarResizeTarget(metadata.width, metadata.height, maxDimension) !== null) {
    return true;
  }
  if (typeof metadata.fileSize === 'number' && metadata.fileSize > MAX_AVATAR_BYTES) {
    return true;
  }
  if (
    typeof metadata.mimeType === 'string' &&
    metadata.mimeType.trim().length > 0 &&
    !isAllowedAvatarMimeType(metadata.mimeType)
  ) {
    return true;
  }
  return false;
}

/**
 * Sanitiza um caminho de objeto armazenado no bucket `avatars`.
 */
export function sanitizeAvatarPath(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.length < 3 || trimmed.length > 256) return null;
  return AVATAR_PATH_REGEX.test(trimmed) ? trimmed : null;
}

/**
 * Verifica se o caminho sanitizado pertence à pasta exclusiva do usuário informado.
 */
export function isAvatarOwnedByUser(avatarPath: string | null | undefined, userId: string): boolean {
  const cleanPath = sanitizeAvatarPath(avatarPath);
  const cleanUserId = typeof userId === 'string' ? userId.trim() : '';
  if (!cleanPath || !cleanUserId) return false;
  return cleanPath.startsWith(`${cleanUserId}/`);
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
 * Valida tamanho, assinatura binária e dimensões reais do arquivo selecionado para avatar.
 */
export function validateAvatarBytes(
  bytes: Uint8Array,
  options?: { maxBytes?: number; maxDimension?: number },
):
  | {
      ok: true;
      contentType: AllowedAvatarMimeType;
      extension: AllowedAvatarExtension;
      width: number;
      height: number;
    }
  | { ok: false; error: string } {
  const maxBytes = options?.maxBytes ?? MAX_AVATAR_BYTES;
  const maxDimension = options?.maxDimension ?? MAX_AVATAR_ADMISSION_DIMENSION;

  if (bytes.byteLength === 0) {
    return { ok: false, error: 'A imagem selecionada está vazia.' };
  }

  if (bytes.byteLength > maxBytes) {
    return {
      ok: false,
      error: 'A imagem excede o limite de 5 MB. Escolha uma imagem menor.',
    };
  }

  const format = detectAvatarImageFormat(bytes);
  if (!format) {
    return {
      ok: false,
      error: 'Formato não suportado. Envie uma imagem JPG, PNG ou WebP.',
    };
  }

  const dimensions = extractAvatarImageDimensions(bytes);
  if (!dimensions) {
    return {
      ok: false,
      error: 'O arquivo de imagem está corrompido ou incompleto. Escolha outra foto.',
    };
  }

  if (dimensions.width > maxDimension || dimensions.height > maxDimension) {
    return {
      ok: false,
      error: 'As dimensões da imagem excedem o limite suportado. Escolha outra foto.',
    };
  }

  return { ok: true, ...format, width: dimensions.width, height: dimensions.height };
}

function generateRandomHex(): string {
  if (typeof globalThis.crypto?.getRandomValues === 'function') {
    const random = new Uint8Array(6);
    globalThis.crypto.getRandomValues(random);
    return Array.from(random, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return Math.random().toString(16).slice(2, 14).padEnd(12, '0');
}

/**
 * Monta um caminho único e seguro na pasta do usuário no bucket `avatars`.
 */
export function buildAvatarStoragePath(
  userId: string,
  extension: AllowedAvatarExtension,
  nowMs = Date.now(),
): string {
  const cleanUserId = userId.trim();
  const timestamp = Math.max(0, Math.trunc(nowMs)).toString(36);
  const suffix = generateRandomHex();
  return `${cleanUserId}/avatar-${timestamp}-${suffix}.${extension}`;
}

/**
 * Retorna um ArrayBuffer exato correspondente à fatia de bytes informada.
 */
export function toExactArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

const AVATAR_SIZE_LIMIT_ERROR = 'A imagem excede o limite de 5 MB. Escolha uma imagem menor.';
const AVATAR_EMPTY_ERROR = 'A imagem selecionada está vazia.';
const AVATAR_FORMAT_ERROR = 'Formato não suportado. Envie uma imagem JPG, PNG ou WebP.';
const AVATAR_READ_ERROR = 'Não foi possível ler a imagem selecionada.';

function concatUint8Chunks(chunks: readonly Uint8Array[], totalBytes: number): Uint8Array {
  if (chunks.length === 1) {
    const single = chunks[0]!;
    return single.byteLength === totalBytes ? single : single.subarray(0, totalBytes);
  }
  const merged = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

/**
 * Lê os bytes de uma Response aplicando limite máximo e inspeção antecipada de cabeçalho sem bufferizar arquivos gigantes.
 */
export async function readBoundedResponseBytes(
  response: Response,
  maxBytes = MAX_AVATAR_BYTES,
): Promise<{ ok: true; bytes: Uint8Array } | { ok: false; error: string }> {
  if (!response.ok) {
    await response.body?.cancel?.().catch(() => {});
    return { ok: false, error: AVATAR_READ_ERROR };
  }

  const contentLengthRaw = response.headers?.get?.('content-length');
  if (contentLengthRaw) {
    const contentLength = Number.parseInt(contentLengthRaw, 10);
    if (Number.isFinite(contentLength)) {
      if (contentLength <= 0) {
        await response.body?.cancel?.().catch(() => {});
        return { ok: false, error: AVATAR_EMPTY_ERROR };
      }
      if (contentLength > maxBytes) {
        await response.body?.cancel?.().catch(() => {});
        return { ok: false, error: AVATAR_SIZE_LIMIT_ERROR };
      }
    }
  }

  if (response.body && typeof response.body.getReader === 'function') {
    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let headerChecked = false;

    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value || value.byteLength === 0) continue;

        totalBytes += value.byteLength;
        if (totalBytes > maxBytes) {
          await reader.cancel().catch(() => {});
          return { ok: false, error: AVATAR_SIZE_LIMIT_ERROR };
        }

        chunks.push(value);

        if (!headerChecked && totalBytes >= AVATAR_HEADER_PEEK_BYTES) {
          headerChecked = true;
          const header = new Uint8Array(AVATAR_HEADER_PEEK_BYTES);
          let filled = 0;
          for (const chunk of chunks) {
            const take = Math.min(chunk.byteLength, AVATAR_HEADER_PEEK_BYTES - filled);
            header.set(chunk.subarray(0, take), filled);
            filled += take;
            if (filled >= AVATAR_HEADER_PEEK_BYTES) break;
          }
          if (!detectAvatarImageFormat(header)) {
            await reader.cancel().catch(() => {});
            return { ok: false, error: AVATAR_FORMAT_ERROR };
          }
        }
      }
    } finally {
      reader.releaseLock?.();
    }

    if (totalBytes === 0) {
      return { ok: false, error: AVATAR_EMPTY_ERROR };
    }

    return { ok: true, bytes: concatUint8Chunks(chunks, totalBytes) };
  }

  if (typeof response.blob === 'function') {
    const blob = await response.blob();
    if (blob.size <= 0) {
      return { ok: false, error: AVATAR_EMPTY_ERROR };
    }
    if (blob.size > maxBytes) {
      return { ok: false, error: AVATAR_SIZE_LIMIT_ERROR };
    }
    if (typeof blob.slice === 'function' && typeof blob.slice(0, 1).arrayBuffer === 'function') {
      const headerBuffer = await blob.slice(0, Math.min(blob.size, AVATAR_HEADER_PEEK_BYTES)).arrayBuffer();
      const headerBytes = new Uint8Array(headerBuffer);
      if (headerBytes.byteLength >= AVATAR_HEADER_PEEK_BYTES && !detectAvatarImageFormat(headerBytes)) {
        return { ok: false, error: AVATAR_FORMAT_ERROR };
      }
      if (typeof blob.arrayBuffer === 'function') {
        return { ok: true, bytes: new Uint8Array(await blob.arrayBuffer()) };
      }
    }
  }

  const arrayBuffer = await response.arrayBuffer();
  return { ok: true, bytes: new Uint8Array(arrayBuffer) };
}

export type FetchLike = (input: string) => Promise<Response>;

/**
 * Valida metadados antes da leitura, lê apenas o necessário e valida assinatura/tamanho finais para upload do avatar.
 */
export async function readAndValidateAvatarAsset(
  asset: AvatarReadInput | null | undefined,
  fetchImpl: FetchLike = (input) => globalThis.fetch(input),
): Promise<
  | {
      ok: true;
      uri: string;
      bytes: Uint8Array;
      contentType: AllowedAvatarMimeType;
      extension: AllowedAvatarExtension;
      width: number;
      height: number;
    }
  | { ok: false; error: string }
> {
  if (!asset?.uri) {
    return { ok: false, error: AVATAR_READ_ERROR };
  }

  const preCheck = validateAvatarMetadata(
    {
      fileSize: asset.fileSize ?? asset.file?.size ?? null,
      width: asset.width ?? null,
      height: asset.height ?? null,
      mimeType: asset.mimeType ?? asset.file?.type ?? null,
    },
    { maxBytes: MAX_AVATAR_BYTES, maxDimension: MAX_AVATAR_SOURCE_DIMENSION, validateMimeType: true },
  );
  if (!preCheck.ok) {
    return preCheck;
  }

  let bytes: Uint8Array;

  if (asset.file) {
    if (asset.file.size <= 0) {
      return { ok: false, error: AVATAR_EMPTY_ERROR };
    }
    if (asset.file.size > MAX_AVATAR_BYTES) {
      return { ok: false, error: AVATAR_SIZE_LIMIT_ERROR };
    }
    if (typeof asset.file.slice === 'function') {
      const headerSlice = asset.file.slice(0, Math.min(asset.file.size, AVATAR_HEADER_PEEK_BYTES));
      if (typeof headerSlice.arrayBuffer === 'function') {
        const headerBytes = new Uint8Array(await headerSlice.arrayBuffer());
        if (headerBytes.byteLength >= AVATAR_HEADER_PEEK_BYTES && !detectAvatarImageFormat(headerBytes)) {
          return { ok: false, error: AVATAR_FORMAT_ERROR };
        }
      }
    }
    bytes = new Uint8Array(await asset.file.arrayBuffer());
  } else {
    const inlineBase64 =
      typeof asset.base64 === 'string' && asset.base64.length > 0
        ? asset.base64
        : asset.uri.startsWith('data:')
          ? asset.uri
          : null;

    if (inlineBase64) {
      const estimatedBytes = estimateBase64ByteLength(inlineBase64);
      if (estimatedBytes <= 0) {
        return { ok: false, error: AVATAR_EMPTY_ERROR };
      }
      if (estimatedBytes > MAX_AVATAR_BYTES) {
        return { ok: false, error: AVATAR_SIZE_LIMIT_ERROR };
      }
      const headerBytes = decodeBase64PrefixToBytes(inlineBase64, AVATAR_HEADER_PEEK_BYTES);
      if (headerBytes.byteLength >= AVATAR_HEADER_PEEK_BYTES && !detectAvatarImageFormat(headerBytes)) {
        return { ok: false, error: AVATAR_FORMAT_ERROR };
      }
      bytes = decodeBase64ToBytes(inlineBase64, MAX_AVATAR_BYTES);
    } else {
      const response = await fetchImpl(asset.uri);
      const bounded = await readBoundedResponseBytes(response, MAX_AVATAR_BYTES);
      if (!bounded.ok) {
        return bounded;
      }
      bytes = bounded.bytes;
    }
  }

  const validation = validateAvatarBytes(bytes);
  if (!validation.ok) {
    return { ok: false, error: validation.error };
  }

  return {
    ok: true,
    uri: asset.uri,
    bytes,
    contentType: validation.contentType,
    extension: validation.extension,
    width: validation.width,
    height: validation.height,
  };
}
