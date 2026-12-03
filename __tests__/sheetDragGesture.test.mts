import assert from 'node:assert/strict';
import test from 'node:test';

import {
  resolveSheetPanActivation,
  resolveSheetPanEndAction,
  SHEET_DRAG_ACTIVATION_PX,
} from '../utils/sheetDragGesture.ts';

const baseInput = {
  dx: 0,
  dy: 0,
  touchStartedInScroll: false,
  scrollOffsetY: 0,
  scrollLayoutHeight: 320,
  scrollContentHeight: 620,
  hasSwipeExpand: false,
  isExpanded: false,
};

test('resolveSheetPanActivation stays pending inside tap threshold and fails on horizontal drag', () => {
  assert.equal(
    resolveSheetPanActivation({ ...baseInput, dx: 2, dy: SHEET_DRAG_ACTIVATION_PX - 1 }),
    'pending',
  );
  assert.equal(
    resolveSheetPanActivation({ ...baseInput, dx: 24, dy: 8 }),
    'fail',
  );
});

test('resolveSheetPanActivation activates downward drag on any free shell area outside ScrollView', () => {
  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: 12,
      touchStartedInScroll: false,
      scrollOffsetY: 140,
    }),
    'activate',
  );
});

test('resolveSheetPanActivation coordinates with ScrollView based on overflow and top offset', () => {
  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: 14,
      touchStartedInScroll: true,
      scrollOffsetY: 0,
    }),
    'activate',
  );

  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: 14,
      touchStartedInScroll: true,
      scrollOffsetY: 48,
    }),
    'fail',
  );

  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: -14,
      touchStartedInScroll: true,
      scrollOffsetY: 0,
      hasSwipeExpand: true,
    }),
    'fail',
  );

  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: 14,
      touchStartedInScroll: true,
      scrollOffsetY: 0,
      scrollLayoutHeight: 400,
      scrollContentHeight: 360,
    }),
    'activate',
  );
});

test('resolveSheetPanActivation allows upward swipe to expand from non-scrolling areas', () => {
  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: -14,
      touchStartedInScroll: false,
      hasSwipeExpand: true,
      isExpanded: false,
    }),
    'activate',
  );

  assert.equal(
    resolveSheetPanActivation({
      ...baseInput,
      dy: -14,
      touchStartedInScroll: false,
      hasSwipeExpand: false,
    }),
    'fail',
  );
});

test('resolveSheetPanEndAction dismisses, collapses, expands, or snaps cleanly', () => {
  assert.equal(
    resolveSheetPanEndAction({
      success: false,
      translationY: 160,
      velocityY: 900,
      windowHeight: 800,
      hasSwipeExpand: false,
      isExpanded: false,
    }),
    'snap',
  );

  assert.equal(
    resolveSheetPanEndAction({
      success: true,
      translationY: 95,
      velocityY: 100,
      windowHeight: 800,
      hasSwipeExpand: true,
      isExpanded: false,
    }),
    'dismiss',
  );

  assert.equal(
    resolveSheetPanEndAction({
      success: true,
      translationY: -70,
      velocityY: -200,
      windowHeight: 800,
      hasSwipeExpand: true,
      isExpanded: false,
    }),
    'expand',
  );

  assert.equal(
    resolveSheetPanEndAction({
      success: true,
      translationY: 90,
      velocityY: 100,
      windowHeight: 800,
      hasSwipeExpand: true,
      isExpanded: true,
    }),
    'collapse',
  );

  assert.equal(
    resolveSheetPanEndAction({
      success: true,
      translationY: 260,
      velocityY: 200,
      windowHeight: 800,
      hasSwipeExpand: true,
      isExpanded: true,
    }),
    'dismiss',
  );
});
