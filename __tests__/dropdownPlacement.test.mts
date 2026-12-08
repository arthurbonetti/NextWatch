import assert from 'node:assert/strict';
import test from 'node:test';

import { computeDropdownPlacement } from '../utils/dropdownPlacement.ts';

test('abre para baixo quando há espaço suficiente abaixo do gatilho', () => {
  const result = computeDropdownPlacement({
    anchor: { x: 20, y: 120, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 800,
    menuHeight: 360,
    topInset: 24,
    bottomInset: 24,
    gap: 6,
    horizontalMargin: 12,
  });

  assert.equal(result.placement, 'bottom');
  assert.equal(result.top, 178);
  assert.equal(result.bottom, undefined);
  assert.equal(result.left, 20);
  assert.equal(result.width, 320);
  assert.equal(result.maxHeight, 598);
  assert.equal(result.scrollable, false);
});

test('abre para cima quando não há espaço suficiente abaixo, mas cabe acima', () => {
  const result = computeDropdownPlacement({
    anchor: { x: 20, y: 560, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 800,
    menuHeight: 360,
    topInset: 24,
    bottomInset: 24,
    gap: 6,
    horizontalMargin: 12,
  });

  assert.equal(result.placement, 'top');
  assert.equal(result.top, undefined);
  assert.equal(result.bottom, 246);
  assert.equal(result.maxHeight, 530);
  assert.equal(result.scrollable, false);
});

test('escolhe o lado com mais espaço (cima) e ativa rolagem quando nenhum lado comporta tudo', () => {
  const result = computeDropdownPlacement({
    anchor: { x: 20, y: 360, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 620,
    menuHeight: 420,
    topInset: 20,
    bottomInset: 20,
    gap: 6,
    horizontalMargin: 12,
  });

  assert.equal(result.placement, 'top');
  assert.equal(result.top, undefined);
  assert.equal(result.bottom, 266);
  assert.equal(result.maxHeight, 334);
  assert.equal(result.scrollable, true);
});

test('escolhe para baixo e ativa rolagem quando há mais espaço abaixo ou empate', () => {
  const moreBelow = computeDropdownPlacement({
    anchor: { x: 20, y: 200, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 620,
    menuHeight: 420,
    topInset: 20,
    bottomInset: 20,
    gap: 6,
    horizontalMargin: 12,
  });

  assert.equal(moreBelow.placement, 'bottom');
  assert.equal(moreBelow.top, 258);
  assert.equal(moreBelow.maxHeight, 342);
  assert.equal(moreBelow.scrollable, true);

  const tie = computeDropdownPlacement({
    anchor: { x: 20, y: 274, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 620,
    menuHeight: 420,
    topInset: 20,
    bottomInset: 20,
    gap: 6,
    horizontalMargin: 12,
  });

  assert.equal(tie.placement, 'bottom');
  assert.equal(tie.maxHeight, 268);
  assert.equal(tie.scrollable, true);
});

test('limita posição e largura horizontal dentro das margens da viewport', () => {
  const clippedLeft = computeDropdownPlacement({
    anchor: { x: -10, y: 100, width: 500, height: 52 },
    viewportWidth: 360,
    viewportHeight: 800,
    menuHeight: 200,
    horizontalMargin: 12,
  });

  assert.equal(clippedLeft.left, 12);
  assert.equal(clippedLeft.width, 336);

  const clippedRight = computeDropdownPlacement({
    anchor: { x: 250, y: 100, width: 200, height: 52 },
    viewportWidth: 360,
    viewportHeight: 800,
    menuHeight: 200,
    horizontalMargin: 12,
  });

  assert.equal(clippedRight.left, 148);
  assert.equal(clippedRight.width, 200);
});

test('respeita topInset e bottomInset impedindo invasão das áreas seguras', () => {
  const bottomBounded = computeDropdownPlacement({
    anchor: { x: 16, y: 10, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 700,
    menuHeight: 200,
    topInset: 80,
    bottomInset: 90,
    gap: 6,
  });

  assert.equal(bottomBounded.placement, 'bottom');
  assert.equal(bottomBounded.top, 80);
  assert.equal(bottomBounded.maxHeight, 530);

  const topBounded = computeDropdownPlacement({
    anchor: { x: 16, y: 630, width: 320, height: 52 },
    viewportWidth: 400,
    viewportHeight: 700,
    menuHeight: 300,
    topInset: 60,
    bottomInset: 80,
    gap: 6,
  });

  assert.equal(topBounded.placement, 'top');
  assert.equal(topBounded.bottom, 80);
  assert.equal(topBounded.maxHeight, 560);
});
