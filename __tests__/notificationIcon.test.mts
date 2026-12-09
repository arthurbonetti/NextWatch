import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { inflateSync } from 'node:zlib';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

function paethPredictor(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function decodeRgbaPng(relativePath: string): {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  pixels: Uint8Array;
} {
  const bytes = readFileSync(resolve(relativePath));
  assert.deepEqual([...bytes.subarray(0, 8)], PNG_SIGNATURE, `Assinatura PNG inválida em ${relativePath}`);

  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  while (offset < bytes.length) {
    const length = bytes.readUInt32BE(offset);
    const type = bytes.subarray(offset + 4, offset + 8).toString('ascii');
    const data = bytes.subarray(offset + 8, offset + 8 + length);

    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      bitDepth = data[8];
      colorType = data[9];
    } else if (type === 'IDAT') {
      idatChunks.push(data);
    } else if (type === 'IEND') {
      break;
    }

    offset += 12 + length;
  }

  assert.equal(bitDepth, 8, 'Ícone de notificação deve usar 8 bits por canal');
  assert.equal(colorType, 6, 'Ícone de notificação deve estar em RGBA (colorType 6) com canal alfa');

  const raw = inflateSync(Buffer.concat(idatChunks));
  const bpp = 4;
  const stride = width * bpp;
  const pixels = new Uint8Array(width * height * bpp);

  for (let y = 0; y < height; y += 1) {
    const filterType = raw[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const outStart = y * stride;

    for (let x = 0; x < stride; x += 1) {
      const val = raw[rowStart + x];
      const left = x >= bpp ? pixels[outStart + x - bpp] : 0;
      const up = y > 0 ? pixels[outStart - stride + x] : 0;
      const upLeft = y > 0 && x >= bpp ? pixels[outStart - stride + x - bpp] : 0;

      let recon = val;
      if (filterType === 1) recon = (val + left) & 0xff;
      else if (filterType === 2) recon = (val + up) & 0xff;
      else if (filterType === 3) recon = (val + Math.floor((left + up) / 2)) & 0xff;
      else if (filterType === 4) recon = (val + paethPredictor(left, up, upLeft)) & 0xff;
      else assert.equal(filterType, 0, `Filtro PNG não suportado: ${filterType}`);

      pixels[outStart + x] = recon;
    }
  }

  return { width, height, bitDepth, colorType, pixels };
}

test('app.json configura ícone monocromático e cor para notificações Android no expo-notifications', () => {
  const appConfig = JSON.parse(readFileSync(resolve('app.json'), 'utf8')) as {
    expo?: { plugins?: unknown[] };
  };
  const plugins = appConfig.expo?.plugins ?? [];
  const notificationsEntry = plugins.find(
    (entry): entry is [string, { icon?: string; color?: string }] =>
      Array.isArray(entry) && entry[0] === 'expo-notifications',
  );

  assert.ok(notificationsEntry, 'Plugin expo-notifications deve estar configurado como tupla [nome, opções] em app.json');
  assert.equal(notificationsEntry[1]?.icon, './assets/images/notification-icon.png');
  assert.match(notificationsEntry[1]?.color ?? '', /^#[0-9A-Fa-f]{6}$/);
  assert.equal(notificationsEntry[1]?.color, '#F3B43F');
  assert.ok(existsSync(resolve(notificationsEntry[1].icon!)), 'Arquivo de ícone de notificação deve existir');
});

test('assets/images/notification-icon.png é 96x96 RGBA monocromático branco com fundo transparente', () => {
  const { width, height, pixels } = decodeRgbaPng('assets/images/notification-icon.png');
  assert.equal(width, 96);
  assert.equal(height, 96);

  let transparentCount = 0;
  let opaqueWhiteCount = 0;

  for (let i = 0; i < pixels.length; i += 4) {
    const r = pixels[i];
    const g = pixels[i + 1];
    const b = pixels[i + 2];
    const a = pixels[i + 3];

    if (a === 0) {
      transparentCount += 1;
    } else {
      assert.equal(r, 255, 'Canal R de pixel visível deve ser 255 (monocromático branco)');
      assert.equal(g, 255, 'Canal G de pixel visível deve ser 255 (monocromático branco)');
      assert.equal(b, 255, 'Canal B de pixel visível deve ser 255 (monocromático branco)');
      if (a === 255) opaqueWhiteCount += 1;
    }
  }

  assert.ok(transparentCount > 0, 'Ícone de notificação deve possuir fundo transparente');
  assert.ok(opaqueWhiteCount > 0, 'Ícone de notificação deve possuir glifo branco opaco');
});

test('plugin expo-notifications aplica metadados e cor esperados para Android', async () => {
  const {
    META_DATA_FCM_NOTIFICATION_ICON,
    META_DATA_FCM_NOTIFICATION_ICON_COLOR,
    META_DATA_LOCAL_NOTIFICATION_ICON,
    META_DATA_LOCAL_NOTIFICATION_ICON_COLOR,
    NOTIFICATION_ICON_COLOR_RESOURCE,
    NOTIFICATION_ICON_RESOURCE,
    setNotificationIconColor,
  } = await import('expo-notifications/plugin/build/withNotificationsAndroid.js');

  assert.equal(META_DATA_LOCAL_NOTIFICATION_ICON, 'expo.modules.notifications.default_notification_icon');
  assert.equal(META_DATA_FCM_NOTIFICATION_ICON, 'com.google.firebase.messaging.default_notification_icon');
  assert.equal(NOTIFICATION_ICON_RESOURCE, '@drawable/notification_icon');
  assert.equal(META_DATA_LOCAL_NOTIFICATION_ICON_COLOR, 'expo.modules.notifications.default_notification_color');
  assert.equal(META_DATA_FCM_NOTIFICATION_ICON_COLOR, 'com.google.firebase.messaging.default_notification_color');
  assert.equal(NOTIFICATION_ICON_COLOR_RESOURCE, '@color/notification_icon_color');

  const updatedColors = setNotificationIconColor('#F3B43F', { resources: { color: [] } });
  assert.deepEqual(updatedColors.resources.color, [
    { $: { name: 'notification_icon_color' }, _: '#F3B43F' },
  ]);
});
