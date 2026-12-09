import assert from 'node:assert/strict';
import test from 'node:test';

import {
  formatWatchFooterLabel,
  isStreamingSectionVisible,
} from '../components/organisms/TitleDetails/watchFooterHelpers.ts';

test('formatWatchFooterLabel adapta preposição por serviço assinado e usa fallback neutro', () => {
  assert.equal(
    formatWatchFooterLabel({
      hasMultipleWatchOptions: true,
      primaryWatchService: 'Netflix',
      hasSingleSubscribedService: false,
    }),
    'Escolher streaming',
  );

  for (const service of ['Netflix', 'Max', 'Crunchyroll', 'Claro tv+']) {
    assert.equal(
      formatWatchFooterLabel({
        hasMultipleWatchOptions: false,
        primaryWatchService: service,
        hasSingleSubscribedService: true,
      }),
      `Assistir na ${service}`,
    );
  }

  for (const service of ['Prime Video', 'Disney+', 'Apple TV+', 'Globoplay', 'Paramount+']) {
    assert.equal(
      formatWatchFooterLabel({
        hasMultipleWatchOptions: false,
        primaryWatchService: service,
        hasSingleSubscribedService: true,
      }),
      `Assistir no ${service}`,
    );
  }

  assert.equal(
    formatWatchFooterLabel({
      hasMultipleWatchOptions: false,
      primaryWatchService: 'MUBI',
      hasSingleSubscribedService: true,
    }),
    'Abrir MUBI',
  );

  assert.equal(
    formatWatchFooterLabel({
      hasMultipleWatchOptions: false,
      primaryWatchService: 'Netflix',
      hasSingleSubscribedService: false,
    }),
    'Abrir Netflix',
  );

  assert.equal(
    formatWatchFooterLabel({
      hasMultipleWatchOptions: false,
      primaryWatchService: null,
      hasSingleSubscribedService: false,
    }),
    'Buscar onde assistir',
  );
});

test('isStreamingSectionVisible respeita área útil, limiar mínimo e medições pendentes', () => {
  assert.equal(
    isStreamingSectionVisible({
      scrollY: 0,
      sectionTop: -1,
      sectionHeight: 120,
      viewportHeight: 700,
      topObstructionHeight: 80,
    }),
    null,
  );

  assert.equal(
    isStreamingSectionVisible({
      scrollY: 0,
      sectionTop: 420,
      sectionHeight: 140,
      viewportHeight: 700,
      topObstructionHeight: 80,
    }),
    true,
  );

  // Rolou até sobrar menos de 28px visíveis abaixo do cabeçalho fixo (420 + 140 - 460 - 80 = 20px)
  assert.equal(
    isStreamingSectionVisible({
      scrollY: 460,
      sectionTop: 420,
      sectionHeight: 140,
      viewportHeight: 700,
      topObstructionHeight: 80,
    }),
    false,
  );

  // Abaixo da área útil da viewport
  assert.equal(
    isStreamingSectionVisible({
      scrollY: 0,
      sectionTop: 720,
      sectionHeight: 140,
      viewportHeight: 700,
      topObstructionHeight: 80,
    }),
    false,
  );
});
