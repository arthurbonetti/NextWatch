import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

import { darkColors, lightColors } from '../constants/themeColors.ts';

function readPngDimensions(relativePath: string): { width: number; height: number } {
  const bytes = readFileSync(resolve(relativePath));
  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  assert.deepEqual([...bytes.subarray(0, 8)], pngSignature, `Assinatura PNG inválida em ${relativePath}`);
  assert.equal(bytes.subarray(12, 16).toString('ascii'), 'IHDR', `Chunk IHDR ausente em ${relativePath}`);
  return {
    width: bytes.readUInt32BE(16),
    height: bytes.readUInt32BE(20),
  };
}

function readSfntTables(relativePath: string): Map<string, Buffer> {
  const bytes = readFileSync(resolve(relativePath));
  assert.deepEqual(
    [...bytes.subarray(0, 4)],
    [0x00, 0x01, 0x00, 0x00],
    `Assinatura sfnt TrueType inválida em ${relativePath}`,
  );
  const numTables = bytes.readUInt16BE(4);
  const tables = new Map<string, Buffer>();
  for (let i = 0; i < numTables; i += 1) {
    const offset = 12 + i * 16;
    const tag = bytes.subarray(offset, offset + 4).toString('ascii');
    const tableOffset = bytes.readUInt32BE(offset + 8);
    const tableLength = bytes.readUInt32BE(offset + 12);
    tables.set(tag, bytes.subarray(tableOffset, tableOffset + tableLength));
  }
  return tables;
}

function parseSvgAttributes(svgContent: string) {
  const viewBoxMatch = svgContent.match(/viewBox="([^"]+)"/);
  const fillMatch = svgContent.match(/fill="([^"]+)"/);
  const fillRuleMatch = svgContent.match(/fill-rule="([^"]+)"/);
  const shapeRenderingMatch = svgContent.match(/shape-rendering="([^"]+)"/);
  const dMatch = svgContent.match(/\sd="([^"]+)"/);

  assert.ok(viewBoxMatch, 'viewBox ausente no SVG');
  assert.ok(fillMatch, 'fill ausente no SVG');
  assert.ok(fillRuleMatch, 'fill-rule ausente no SVG');
  assert.ok(shapeRenderingMatch, 'shape-rendering ausente no SVG');
  assert.ok(dMatch, 'atributo d ausente no SVG');

  return {
    viewBox: viewBoxMatch[1],
    fill: fillMatch[1],
    fillRule: fillRuleMatch[1],
    shapeRendering: shapeRenderingMatch[1],
    d: dMatch[1],
  };
}

function parseSubpaths(d: string): Array<Array<{ x: number; y: number }>> {
  const subpaths: Array<Array<{ x: number; y: number }>> = [];
  for (const raw of d.split('Z')) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    if (trimmed.includes('Q')) continue;
    const pts: Array<{ x: number; y: number }> = [];
    const matches = trimmed.matchAll(/[ML](-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g);
    for (const m of matches) {
      pts.push({ x: Number(m[1]), y: Number(m[2]) });
    }
    if (pts.length > 0) subpaths.push(pts);
  }
  return subpaths;
}

function angleDeg(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI;
}

function perpDistToLine(
  p: { x: number; y: number },
  a: { x: number; y: number },
  b: { x: number; y: number },
): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return Math.abs(dy * p.x - dx * p.y + b.x * a.y - b.y * a.x) / Math.hypot(dx, dy);
}

test('SVGs claro e escuro possuem paridade geométrica exata e cores alinhadas ao tema', () => {
  const claroSvg = readFileSync(resolve('assets/brand/nextwatch-claro.svg'), 'utf8');
  const escuroSvg = readFileSync(resolve('assets/brand/nextwatch-escuro.svg'), 'utf8');

  const claro = parseSvgAttributes(claroSvg);
  const escuro = parseSvgAttributes(escuroSvg);

  assert.equal(claro.viewBox, '0 0 6885 765');
  assert.equal(escuro.viewBox, '0 0 6885 765');
  assert.equal(claro.fillRule, 'evenodd');
  assert.equal(escuro.fillRule, 'evenodd');
  assert.equal(claro.shapeRendering, 'geometricPrecision');
  assert.equal(escuro.shapeRendering, 'geometricPrecision');
  assert.equal(claro.d, escuro.d, 'Contorno vetorial d deve ser idêntico entre tema claro e escuro');

  assert.equal(claro.fill.toUpperCase(), lightColors.textPrimary.toUpperCase());
  assert.equal(escuro.fill.toUpperCase(), darkColors.textPrimary.toUpperCase());
});

test('PNGs claro e escuro possuem alta resolução (2160x240) e proporção exata 9:1', () => {
  const claroPng = readPngDimensions('assets/brand/nextwatch-claro.png');
  const escuroPng = readPngDimensions('assets/brand/nextwatch-escuro.png');

  assert.deepEqual(claroPng, { width: 2160, height: 240 });
  assert.deepEqual(escuroPng, { width: 2160, height: 240 });
  assert.ok(claroPng.width >= 2000, 'Largura do PNG deve ser >= 2000px');
  assert.equal(claroPng.width / claroPng.height, 9);
});

test('invariantes geométricas: cortes retos no E/T, stencil colinear e paralelo no X e Play no A', () => {
  const claroSvg = readFileSync(resolve('assets/brand/nextwatch-claro.svg'), 'utf8');
  const { d } = parseSvgAttributes(claroSvg);
  const subpaths = parseSubpaths(d);

  // Índices dos subcaminhos poligonais (C usa Q e é ignorado por parseSubpaths):
  // 0: N, 1: E, 2: X barra principal, 3: X braço TL, 4: X braço BR, 5: T1, 6: W, 7: A externo, 8: A Play, 9: T2, 10: H
  assert.equal(subpaths.length, 11);

  // E (índice 1): 3 cortes diagonais retos e marcados (dx >= 100)
  const glyphE = subpaths[1];
  const eCuts = [
    [glyphE[2], glyphE[3]],
    [glyphE[6], glyphE[7]],
    [glyphE[10], glyphE[11]],
  ];
  for (const [topPt, bottomPt] of eCuts) {
    assert.ok(topPt.x - bottomPt.x >= 100, 'Corte diagonal do E deve ser marcado (>= 100 unidades)');
    assert.equal(bottomPt.y - topPt.y, 122);
  }

  // T1 e T2 (índices 5 e 9): corte diagonal reto na asa direita (dx >= 100)
  for (const tIdx of [5, 9]) {
    const glyphT = subpaths[tIdx];
    assert.ok(glyphT[4].x - glyphT[5].x >= 100, 'Corte diagonal do T deve ser marcado (>= 100 unidades)');
    assert.equal(glyphT[5].y - glyphT[4].y, 122);
  }

  // X (índices 2, 3, 4): braços perfeitamente colineares e fenda paralela >= 130 unidades
  const xMain = subpaths[2]; // [(BL), (TR_left), (TR_right), (BR_right)]
  const xTopLeft = subpaths[3]; // [(TL_left), (TL_right), (cut_top), (cut_bot)]
  const xBotRight = subpaths[4]; // [(cut_top), (BR_right), (BR_left), (cut_bot)]

  const mainAngle = angleDeg(xMain[1], xMain[0]);
  const tlCutAngle = angleDeg(xTopLeft[2], xTopLeft[3]);
  const brCutAngle = angleDeg(xBotRight[0], xBotRight[3]);

  assert.ok(Math.abs(mainAngle - tlCutAngle) < 0.15, `Corte TL do X desalinhado: ${mainAngle} vs ${tlCutAngle}`);
  assert.ok(Math.abs(mainAngle - brCutAngle) < 0.15, `Corte BR do X desalinhado: ${mainAngle} vs ${brCutAngle}`);

  // Colinearidade dos dois braços destacados ao longo da diagonal secundária
  const secOuterAngle = angleDeg(xTopLeft[0], xBotRight[2]);
  const tlOuterAngle = angleDeg(xTopLeft[0], xTopLeft[3]);
  const brInnerAngle = angleDeg(xBotRight[3], xBotRight[2]);
  assert.ok(Math.abs(secOuterAngle - tlOuterAngle) < 0.15, 'Borda externa do braço TL do X fora da linha');
  assert.ok(Math.abs(secOuterAngle - brInnerAngle) < 0.15, 'Borda interna do braço BR do X fora da linha');

  // Largura perpendicular mínima da fenda do X
  const tlGap = Math.min(
    perpDistToLine(xTopLeft[2], xMain[0], xMain[1]),
    perpDistToLine(xTopLeft[3], xMain[0], xMain[1]),
  );
  const brGap = Math.min(
    perpDistToLine(xBotRight[0], xMain[2], xMain[3]),
    perpDistToLine(xBotRight[3], xMain[2], xMain[3]),
  );
  assert.ok(tlGap >= 135, `Fenda TL do X estreita demais: ${tlGap}`);
  assert.ok(brGap >= 135, `Fenda BR do X estreita demais: ${brGap}`);

  // A (índices 7 e 8): recorte interno Play triangular com paredes sólidas
  const aPlay = subpaths[8];
  assert.equal(aPlay.length, 3);
  assert.equal(aPlay[0].x, aPlay[2].x, 'Base esquerda do Play no A deve ser vertical reta');
  assert.ok(aPlay[1].x > aPlay[0].x, 'Ponta do Play no A deve apontar para a direita');
  assert.ok(
    Math.abs((aPlay[0].y + aPlay[2].y) / 2 - aPlay[1].y) < 0.1,
    'Ponta do Play no A deve estar centralizada verticalmente',
  );
});

test('TTFs NextWatchTemaClaro-Bold e NextWatchWRevisado-Bold possuem contornos glyf e métricas hmtx idênticos', () => {
  const claroTtf = readSfntTables('assets/fonts/NextWatchTemaClaro-Bold.ttf');
  const escuroTtf = readSfntTables('assets/fonts/NextWatchWRevisado-Bold.ttf');

  assert.ok(claroTtf.has('glyf') && escuroTtf.has('glyf'));
  assert.ok(claroTtf.has('hmtx') && escuroTtf.has('hmtx'));
  assert.equal(
    Buffer.compare(claroTtf.get('glyf')!, escuroTtf.get('glyf')!),
    0,
    'Tabela glyf dos TTFs claro e escuro deve ser idêntica',
  );
  assert.equal(
    Buffer.compare(claroTtf.get('hmtx')!, escuroTtf.get('hmtx')!),
    0,
    'Tabela hmtx dos TTFs claro e escuro deve ser idêntica',
  );
});

test('NextWatchWordmark usa SVGs claro/escuro com proporção 9:1 e Home removeu brandTitle distorcido', () => {
  const wordmarkSrc = readFileSync(resolve('components/atoms/NextWatchWordmark.tsx'), 'utf8');
  const homeSrc = readFileSync(resolve('app/(tabs)/index.tsx'), 'utf8');

  assert.ok(wordmarkSrc.includes("require('@/assets/brand/nextwatch-claro.svg')"));
  assert.ok(wordmarkSrc.includes("require('@/assets/brand/nextwatch-escuro.svg')"));
  assert.ok(wordmarkSrc.includes('6885 / 765'));
  assert.equal(wordmarkSrc.includes('allowDownscaling={false}'), false);
  assert.equal(wordmarkSrc.includes('contentFit="fill"'), false);

  assert.ok(homeSrc.includes('<NextWatchWordmark />'));
  assert.equal(homeSrc.includes('brandTitle'), false);
  assert.equal(homeSrc.includes('nextwatch-claro.png'), false);
  assert.equal(homeSrc.includes('nextwatch-escuro.png'), false);
});
