import {
  type AllowedAvatarExtension,
  type AllowedAvatarMimeType,
  AVATAR_HEADER_PEEK_BYTES,
  decodeBase64PrefixToBytes,
  decodeBase64ToBytes,
  detectAvatarImageFormat,
  estimateBase64ByteLength,
  extractAvatarImageDimensions,
} from './avatarBinaryParser.ts';

export const MAX_AVATAR_BYTES = 5 * 1024 * 1024;
export const MAX_AVATAR_DIMENSION = 384;
export const MAX_AVATAR_ADMISSION_DIMENSION = 4096;
export const MAX_AVATAR_SOURCE_BYTES = 25 * 1024 * 1024;
export const MAX_AVATAR_SOURCE_DIMENSION = 16_384;

export const AVATAR_PATH_REGEX =
  /^[0-9a-fA-F-]{36}\/avatar-[0-9a-zA-Z_-]+\.(jpg|jpeg|png|webp)$/;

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

/**
 * Verifica se o MIME type declarado corresponde a um formato de avatar aceito.
 */
export function isAllowedAvatarMimeType(mimeType: string | null | undefined): boolean {
  if (typeof mimeType !== 'string') return false;
  return ALLOWED_AVATAR_MIME_TYPES.has(mimeType.trim().toLowerCase());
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
