import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AVATAR_HEADER_PEEK_BYTES,
  AVATAR_PATH_REGEX,
  buildAvatarStoragePath,
  computeAvatarResizeTarget,
  decodeBase64PrefixToBytes,
  decodeBase64ToBytes,
  detectAvatarImageFormat,
  estimateBase64ByteLength,
  extractAvatarImageDimensions,
  isAvatarOwnedByUser,
  MAX_AVATAR_ADMISSION_DIMENSION,
  MAX_AVATAR_BYTES,
  MAX_AVATAR_DIMENSION,
  readAndValidateAvatarAsset,
  readBoundedResponseBytes,
  sanitizeAvatarPath,
  shouldManipulateAvatarAsset,
  toExactArrayBuffer,
  validateAvatarBytes,
  validateAvatarMetadata,
} from '../utils/avatarImage.ts';

function makeJpegBytes(width = 64, height = 64): Uint8Array {
  return new Uint8Array([
    0xff, 0xd8,
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x0b, 0x08, (height >> 8) & 0xff, height & 0xff, (width >> 8) & 0xff, width & 0xff, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ]);
}

function makePngBytes(width = 64, height = 64): Uint8Array {
  return new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d,
    0x49, 0x48, 0x44, 0x52,
    (width >>> 24) & 0xff, (width >>> 16) & 0xff, (width >>> 8) & 0xff, width & 0xff,
    (height >>> 24) & 0xff, (height >>> 16) & 0xff, (height >>> 8) & 0xff, height & 0xff,
    0x08, 0x02, 0x00, 0x00, 0x00,
  ]);
}

function makeWebpVp8Bytes(width = 64, height = 64): Uint8Array {
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x1a, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x20, 0x0a, 0x00, 0x00, 0x00,
    0x10, 0x00, 0x00, 0x9d, 0x01, 0x2a, width & 0xff, (width >> 8) & 0x3f, height & 0xff, (height >> 8) & 0x3f,
  ]);
}

function makeWebpVp8lBytes(width = 64, height = 64): Uint8Array {
  const w = width - 1;
  const h = height - 1;
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x11, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x4c, 0x05, 0x00, 0x00, 0x00,
    0x2f,
    w & 0xff,
    ((w >> 8) & 0x3f) | ((h & 0x03) << 6),
    (h >> 2) & 0xff,
    (h >> 10) & 0x0f,
  ]);
}

function makeWebpVp8xBytes(width = 64, height = 64): Uint8Array {
  const w = width - 1;
  const h = height - 1;
  return new Uint8Array([
    0x52, 0x49, 0x46, 0x46, 0x16, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50,
    0x56, 0x50, 0x38, 0x58, 0x0a, 0x00, 0x00, 0x00,
    0x00, 0x00, 0x00, 0x00,
    w & 0xff, (w >> 8) & 0xff, (w >> 16) & 0xff,
    h & 0xff, (h >> 8) & 0xff, (h >> 16) & 0xff,
  ]);
}

test('decodeBase64ToBytes handles raw base64 and data URI prefixes', () => {
  const pngPrefix = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).toString('base64');
  const rawBytes = decodeBase64ToBytes(pngPrefix);
  const dataUriBytes = decodeBase64ToBytes(`data:image/png;base64,${pngPrefix}`);

  assert.deepEqual(Array.from(rawBytes), [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual(Array.from(dataUriBytes), Array.from(rawBytes));
  assert.equal(decodeBase64ToBytes('').length, 0);
});

test('detectAvatarImageFormat, extractAvatarImageDimensions, and validateAvatarBytes accept valid JPEG, PNG, and WebP headers', () => {
  const jpegBytes = makeJpegBytes(320, 240);
  const pngBytes = makePngBytes(128, 256);
  const webpVp8Bytes = makeWebpVp8Bytes(384, 384);
  const webpVp8lBytes = makeWebpVp8lBytes(200, 150);
  const webpVp8xBytes = makeWebpVp8xBytes(512, 512);

  assert.deepEqual(detectAvatarImageFormat(jpegBytes), {
    contentType: 'image/jpeg',
    extension: 'jpg',
  });
  assert.deepEqual(extractAvatarImageDimensions(jpegBytes), { width: 320, height: 240 });
  assert.deepEqual(extractAvatarImageDimensions(pngBytes), { width: 128, height: 256 });
  assert.deepEqual(extractAvatarImageDimensions(webpVp8Bytes), { width: 384, height: 384 });
  assert.deepEqual(extractAvatarImageDimensions(webpVp8lBytes), { width: 200, height: 150 });
  assert.deepEqual(extractAvatarImageDimensions(webpVp8xBytes), { width: 512, height: 512 });

  assert.deepEqual(validateAvatarBytes(jpegBytes), {
    ok: true,
    contentType: 'image/jpeg',
    extension: 'jpg',
    width: 320,
    height: 240,
  });
  assert.deepEqual(validateAvatarBytes(pngBytes), {
    ok: true,
    contentType: 'image/png',
    extension: 'png',
    width: 128,
    height: 256,
  });
  assert.deepEqual(validateAvatarBytes(webpVp8Bytes), {
    ok: true,
    contentType: 'image/webp',
    extension: 'webp',
    width: 384,
    height: 384,
  });
});

test('validateAvatarBytes rejects empty buffers, unsupported magic bytes, corrupted images, oversized dimensions, and oversized files', () => {
  assert.equal(validateAvatarBytes(new Uint8Array(0)).ok, false);

  const gifBytes = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61]);
  assert.equal(validateAvatarBytes(gifBytes).ok, false);

  const truncatedJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
  assert.equal(validateAvatarBytes(truncatedJpeg).ok, false);

  const truncatedPng = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]);
  assert.equal(validateAvatarBytes(truncatedPng).ok, false);

  const zeroDimPng = makePngBytes(0, 128);
  assert.equal(validateAvatarBytes(zeroDimPng).ok, false);

  const hugeDimPng = makePngBytes(MAX_AVATAR_ADMISSION_DIMENSION + 1, 128);
  assert.equal(validateAvatarBytes(hugeDimPng).ok, false);

  const oversized = new Uint8Array(MAX_AVATAR_BYTES + 1);
  oversized.set(makeJpegBytes(64, 64), 0);
  assert.equal(validateAvatarBytes(oversized).ok, false);
});

test('buildAvatarStoragePath, sanitizeAvatarPath, and isAvatarOwnedByUser enforce UUID folder and safe extensions', () => {
  const userId = '550e8400-e29b-41d4-a716-446655440000';
  const otherUserId = '660e8400-e29b-41d4-a716-446655440000';
  const generated = buildAvatarStoragePath(userId, 'png', 1732147200000);

  assert.equal(AVATAR_PATH_REGEX.test(generated), true);
  assert.equal(sanitizeAvatarPath(generated), generated);
  assert.equal(sanitizeAvatarPath(`  ${generated}  `), generated);
  assert.equal(isAvatarOwnedByUser(generated, userId), true);
  assert.equal(isAvatarOwnedByUser(generated, otherUserId), false);
  assert.equal(isAvatarOwnedByUser(null, userId), false);

  assert.equal(sanitizeAvatarPath(`../${userId}/avatar-123.png`), null);
  assert.equal(sanitizeAvatarPath(`${userId}/avatar-123.svg`), null);
  assert.equal(sanitizeAvatarPath('not-a-uuid/avatar-123.png'), null);
  assert.equal(sanitizeAvatarPath(null), null);
});

test('toExactArrayBuffer slices a subarray to its exact byte bounds', () => {
  const backing = new Uint8Array([1, 2, 3, 4, 5, 6]);
  const view = backing.subarray(2, 5);
  const exact = toExactArrayBuffer(view);

  assert.equal(exact.byteLength, 3);
  assert.deepEqual(Array.from(new Uint8Array(exact)), [3, 4, 5]);
});

test('estimateBase64ByteLength and decodeBase64PrefixToBytes inspect size and magic bytes without full decode', () => {
  const pngHeader = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4, 5, 6, 7, 8]);
  const b64 = `data:image/png;base64,${Buffer.from(pngHeader).toString('base64')}`;

  assert.equal(estimateBase64ByteLength(b64), pngHeader.byteLength);
  assert.equal(estimateBase64ByteLength(''), 0);

  const prefix = decodeBase64PrefixToBytes(b64, AVATAR_HEADER_PEEK_BYTES);
  assert.equal(prefix.byteLength, AVATAR_HEADER_PEEK_BYTES);
  assert.deepEqual(detectAvatarImageFormat(prefix), {
    contentType: 'image/png',
    extension: 'png',
  });

  assert.throws(() => decodeBase64ToBytes(b64, 8), /limite/);
});

test('validateAvatarMetadata, computeAvatarResizeTarget, and shouldManipulateAvatarAsset handle size/dimension guards', () => {
  assert.equal(validateAvatarMetadata({ fileSize: 0 }).ok, false);
  assert.equal(validateAvatarMetadata({ fileSize: MAX_AVATAR_BYTES + 1 }).ok, false);
  assert.equal(validateAvatarMetadata({ width: -10, height: 100 }).ok, false);
  assert.equal(validateAvatarMetadata({ width: 20_000, height: 100 }).ok, false);
  assert.equal(validateAvatarMetadata({ mimeType: 'image/gif' }).ok, false);
  assert.equal(
    validateAvatarMetadata({ fileSize: 1024, width: 384, height: 384, mimeType: 'image/jpeg' }).ok,
    true,
  );

  assert.equal(computeAvatarResizeTarget(384, 384), null);
  assert.equal(computeAvatarResizeTarget(200, 300), null);
  assert.deepEqual(computeAvatarResizeTarget(2000, 1000), {
    width: MAX_AVATAR_DIMENSION,
    height: 192,
  });
  assert.deepEqual(computeAvatarResizeTarget(1000, 2000), {
    width: 192,
    height: MAX_AVATAR_DIMENSION,
  });

  assert.equal(shouldManipulateAvatarAsset({ width: 384, height: 384, fileSize: 120_000, mimeType: 'image/jpeg' }), false);
  assert.equal(shouldManipulateAvatarAsset({ width: 800, height: 800, fileSize: 120_000, mimeType: 'image/jpeg' }), true);
  assert.equal(shouldManipulateAvatarAsset({ width: 300, height: 300, fileSize: MAX_AVATAR_BYTES + 10, mimeType: 'image/jpeg' }), true);
  assert.equal(shouldManipulateAvatarAsset({ width: 300, height: 300, fileSize: 50_000, mimeType: 'image/heic' }), true);
});

test('readBoundedResponseBytes aborts on oversized Content-Length, oversized stream, and bad magic bytes', async () => {
  const oversizedHeaderResp = new Response(null, {
    status: 200,
    headers: { 'content-length': String(MAX_AVATAR_BYTES + 10) },
  });
  assert.equal((await readBoundedResponseBytes(oversizedHeaderResp)).ok, false);

  let pulledChunks = 0;
  let canceled = false;
  const oversizedStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      pulledChunks += 1;
      const chunk = new Uint8Array(2 * 1024 * 1024);
      if (pulledChunks === 1) {
        chunk.set([0xff, 0xd8, 0xff], 0);
      }
      controller.enqueue(chunk);
    },
    cancel() {
      canceled = true;
    },
  });
  const streamResp = new Response(oversizedStream, { status: 200 });
  const oversizedResult = await readBoundedResponseBytes(streamResp);
  assert.equal(oversizedResult.ok, false);
  assert.equal(canceled, true);
  assert.equal(pulledChunks, 3);

  let badMagicPulled = 0;
  let badMagicCanceled = false;
  const badMagicStream = new ReadableStream<Uint8Array>({
    pull(controller) {
      badMagicPulled += 1;
      const chunk = new Uint8Array(1024);
      chunk.set([0x47, 0x49, 0x46, 0x38, 0x39, 0x61], 0); // GIF89a
      controller.enqueue(chunk);
    },
    cancel() {
      badMagicCanceled = true;
    },
  });
  const badMagicResult = await readBoundedResponseBytes(new Response(badMagicStream, { status: 200 }));
  assert.equal(badMagicResult.ok, false);
  assert.equal(badMagicCanceled, true);
  assert.equal(badMagicPulled, 1);

  const validJpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01]);
  const validResult = await readBoundedResponseBytes(new Response(validJpeg, { status: 200 }));
  assert.equal(validResult.ok, true);
  if (validResult.ok) {
    assert.deepEqual(Array.from(validResult.bytes), Array.from(validJpeg));
  }
});

test('readAndValidateAvatarAsset validates metadata, Blob slices, base64, and URI fetches', async () => {
  let fetchCalled = false;
  const oversizedMeta = await readAndValidateAvatarAsset(
    {
      uri: 'file:///large.jpg',
      fileSize: MAX_AVATAR_BYTES + 1,
      width: 384,
      height: 384,
    },
    async () => {
      fetchCalled = true;
      return new Response(new Uint8Array(0));
    },
  );
  assert.equal(oversizedMeta.ok, false);
  assert.equal(fetchCalled, false);

  const hugeBase64Payload = 'A'.repeat(Math.ceil(((MAX_AVATAR_BYTES + 100) * 4) / 3));
  const oversizedB64 = await readAndValidateAvatarAsset({
    uri: 'file:///huge.jpg',
    base64: hugeBase64Payload,
  });
  assert.equal(oversizedB64.ok, false);

  const jpegBytes = makeJpegBytes(384, 384);
  const blobAsset = new Blob([toExactArrayBuffer(jpegBytes)], { type: 'image/jpeg' });
  const fromBlob = await readAndValidateAvatarAsset({
    uri: 'blob:http://localhost/avatar',
    width: 384,
    height: 384,
    file: blobAsset,
  });
  assert.equal(fromBlob.ok, true);
  if (fromBlob.ok) {
    assert.equal(fromBlob.contentType, 'image/jpeg');
    assert.equal(fromBlob.extension, 'jpg');
    assert.equal(fromBlob.width, 384);
    assert.equal(fromBlob.height, 384);
    assert.deepEqual(Array.from(fromBlob.bytes), Array.from(jpegBytes));
  }

  const fromUri = await readAndValidateAvatarAsset(
    { uri: 'file:///avatar.jpg', width: 384, height: 384, mimeType: 'image/jpeg' },
    async () => new Response(toExactArrayBuffer(jpegBytes), { status: 200 }),
  );
  assert.equal(fromUri.ok, true);
});
