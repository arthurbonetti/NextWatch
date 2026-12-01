import assert from 'node:assert/strict';
import test from 'node:test';

import {
  clampSpotlightRect,
  computeIdealScrollOffset,
  computeTooltipLayout,
  getHomeTourStep,
  getNextHomeTourStage,
  getPreviousHomeTourStage,
  HOME_TOUR_STEPS,
} from '../utils/welcomeTour.ts';

test('HOME_TOUR_STEPS defines 6 steps ending with streaming and first-draw', () => {
  assert.equal(HOME_TOUR_STEPS.length, 6);
  assert.equal(HOME_TOUR_STEPS[0]?.id, 'topbar-actions');
  assert.equal(HOME_TOUR_STEPS[4]?.id, 'streaming');
  assert.equal(HOME_TOUR_STEPS[4]?.interactive, 'add-streaming');
  assert.equal(HOME_TOUR_STEPS[5]?.id, 'first-draw');
  assert.equal(HOME_TOUR_STEPS[5]?.interactive, 'first-draw');
});

test('getHomeTourStep and stage navigation transitions cover full tour lifecycle', () => {
  assert.equal(getHomeTourStep('idle'), null);
  assert.equal(getHomeTourStep('welcome'), null);
  assert.equal(getHomeTourStep('completed'), null);
  assert.equal(getHomeTourStep('streaming')?.stepNumber, 5);

  assert.equal(getNextHomeTourStage('idle'), 'welcome');
  assert.equal(getNextHomeTourStage('welcome'), 'topbar-actions');
  assert.equal(getNextHomeTourStage('topbar-actions'), 'stats');
  assert.equal(getNextHomeTourStage('stats'), 'today');
  assert.equal(getNextHomeTourStage('today'), 'tab-bar');
  assert.equal(getNextHomeTourStage('tab-bar'), 'streaming');
  assert.equal(getNextHomeTourStage('streaming'), 'first-draw');
  assert.equal(getNextHomeTourStage('first-draw'), 'completed');
  assert.equal(getNextHomeTourStage('completed'), 'idle');

  assert.equal(getPreviousHomeTourStage('idle'), 'idle');
  assert.equal(getPreviousHomeTourStage('welcome'), 'idle');
  assert.equal(getPreviousHomeTourStage('topbar-actions'), 'welcome');
  assert.equal(getPreviousHomeTourStage('stats'), 'topbar-actions');
  assert.equal(getPreviousHomeTourStage('today'), 'stats');
  assert.equal(getPreviousHomeTourStage('tab-bar'), 'today');
  assert.equal(getPreviousHomeTourStage('streaming'), 'tab-bar');
  assert.equal(getPreviousHomeTourStage('first-draw'), 'streaming');
  assert.equal(getPreviousHomeTourStage('completed'), 'first-draw');
});

test('clampSpotlightRect applies padding, rounds integers, clamps viewport edges, and bounds radius', () => {
  const normal = clampSpotlightRect(
    { x: 20.4, y: 100.6, width: 120.2, height: 48.3 },
    6,
    20,
    { width: 390, height: 844 },
  );
  assert.deepEqual(normal, {
    x: 14,
    y: 95,
    width: 133,
    height: 60,
    radius: 20,
  });

  const edge = clampSpotlightRect(
    { x: 0, y: 1, width: 400, height: 18 },
    8,
    50,
    { width: 360, height: 640 },
  );
  assert.equal(edge.x, 4);
  assert.equal(edge.y, 4);
  assert.equal(edge.width, 352);
  assert.equal(edge.height, 23);
  assert.equal(edge.radius, 11);
});

test('computeTooltipLayout places tooltip cleanly across mobile and desktop viewports', () => {
  const topTarget = computeTooltipLayout({
    cutout: { x: 260, y: 52, width: 100, height: 48, radius: 24 },
    viewport: { width: 360, height: 780 },
    insets: { top: 44, bottom: 20 },
    cardWidth: 328,
    cardHeight: 210,
    preferredPlacement: 'below',
  });
  assert.equal(topTarget.placement, 'below');
  assert.equal(topTarget.top, 114);
  assert.equal(topTarget.left, 16);
  assert.equal(topTarget.showArrow, true);
  assert.ok(topTarget.arrowLeft >= 22 && topTarget.arrowLeft <= 328 - 38);

  const bottomTarget = computeTooltipLayout({
    cutout: { x: 20, y: 690, width: 320, height: 64, radius: 30 },
    viewport: { width: 360, height: 780 },
    insets: { top: 44, bottom: 20 },
    cardWidth: 328,
    cardHeight: 210,
    preferredPlacement: 'below',
  });
  assert.equal(bottomTarget.placement, 'above');
  assert.equal(bottomTarget.top, 466);
  assert.equal(bottomTarget.showArrow, true);

  const desktopTarget = computeTooltipLayout({
    cutout: { x: 820, y: 120, width: 120, height: 48, radius: 20 },
    viewport: { width: 1280, height: 800 },
    insets: { top: 0, bottom: 0 },
    cardWidth: 392,
    cardHeight: 210,
    preferredPlacement: 'above',
  });
  assert.equal(desktopTarget.placement, 'below');
  assert.equal(desktopTarget.left, 684);
  assert.equal(desktopTarget.arrowLeft, 188);
  assert.equal(desktopTarget.showArrow, true);
});

test('computeIdealScrollOffset keeps top targets at 0 and frames lower targets cleanly', () => {
  assert.equal(
    computeIdealScrollOffset({
      targetId: 'stats',
      sectionY: 18,
      sectionHeight: 74,
      scrollViewportHeight: 680,
      preferredPlacement: 'below',
    }),
    0,
  );
  assert.equal(
    computeIdealScrollOffset({
      targetId: 'hero',
      sectionY: 112,
      sectionHeight: 210,
      scrollViewportHeight: 680,
      preferredPlacement: 'below',
    }),
    0,
  );

  assert.equal(
    computeIdealScrollOffset({
      targetId: 'services',
      sectionY: 350,
      sectionHeight: 130,
      scrollViewportHeight: 680,
      preferredPlacement: 'below',
    }),
    334,
  );

  assert.equal(
    computeIdealScrollOffset({
      targetId: 'today',
      sectionY: 510,
      sectionHeight: 260,
      scrollViewportHeight: 680,
      preferredPlacement: 'above',
    }),
    222,
  );
});
