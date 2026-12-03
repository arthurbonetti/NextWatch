export const SHEET_DRAG_ACTIVATION_PX = 6;
const HORIZONTAL_DOMINANCE_RATIO = 1.15;
const SCROLL_TOP_TOLERANCE_PX = 2;
const EXPAND_TRIGGER_DISTANCE_PX = 55;
const EXPAND_TRIGGER_VELOCITY = 500;
const COLLAPSE_TRIGGER_DISTANCE_PX = 55;
const COLLAPSE_TRIGGER_VELOCITY = 450;
const DISMISS_TRIGGER_DISTANCE_PX = 80;
const DISMISS_TRIGGER_VELOCITY = 550;
const EXPANDED_DISMISS_MIN_DISTANCE_PX = 200;
const EXPANDED_DISMISS_WINDOW_RATIO = 0.28;

export type SheetPanActivationDecision = 'pending' | 'activate' | 'fail';
export type SheetPanEndAction = 'dismiss' | 'expand' | 'collapse' | 'snap';

export type SheetPanActivationInput = {
  dx: number;
  dy: number;
  touchStartedInScroll: boolean;
  scrollOffsetY: number;
  scrollLayoutHeight: number;
  scrollContentHeight: number;
  hasSwipeExpand: boolean;
  isExpanded: boolean;
};

export type SheetPanEndInput = {
  success: boolean;
  translationY: number;
  velocityY: number;
  windowHeight: number;
  hasSwipeExpand: boolean;
  isExpanded: boolean;
};

/**
 * Decide se um gesto vertical no sheet deve ativar o arraste do shell,
 * falhar (cedendo para scroll interno ou gesto horizontal) ou aguardar mais movimento.
 */
export function resolveSheetPanActivation({
  dx,
  dy,
  touchStartedInScroll,
  scrollOffsetY,
  scrollLayoutHeight,
  scrollContentHeight,
  hasSwipeExpand,
  isExpanded,
}: SheetPanActivationInput): SheetPanActivationDecision {
  'worklet';
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);

  if (absDx < SHEET_DRAG_ACTIVATION_PX && absDy < SHEET_DRAG_ACTIVATION_PX) {
    return 'pending';
  }

  if (absDx > absDy * HORIZONTAL_DOMINANCE_RATIO) {
    return 'fail';
  }

  const hasVerticalOverflow =
    scrollLayoutHeight > 0 && scrollContentHeight > scrollLayoutHeight + SCROLL_TOP_TOLERANCE_PX;
  const isScrollAtTop = scrollOffsetY <= SCROLL_TOP_TOLERANCE_PX;

  if (dy > 0) {
    if (!touchStartedInScroll || !hasVerticalOverflow || isScrollAtTop) {
      return 'activate';
    }
    return 'fail';
  }

  if (hasSwipeExpand && !isExpanded && (!touchStartedInScroll || !hasVerticalOverflow)) {
    return 'activate';
  }

  return 'fail';
}

/**
 * Resolve a ação final ao soltar o gesto do sheet (fechar, expandir, recolher ou voltar ao repouso).
 */
export function resolveSheetPanEndAction({
  success,
  translationY,
  velocityY,
  windowHeight,
  hasSwipeExpand,
  isExpanded,
}: SheetPanEndInput): SheetPanEndAction {
  'worklet';
  if (!success) {
    return 'snap';
  }

  if (
    hasSwipeExpand &&
    (translationY < -EXPAND_TRIGGER_DISTANCE_PX || velocityY < -EXPAND_TRIGGER_VELOCITY)
  ) {
    return 'expand';
  }

  if (hasSwipeExpand && isExpanded) {
    const deepDismissThreshold = Math.max(
      EXPANDED_DISMISS_MIN_DISTANCE_PX,
      Math.round(windowHeight * EXPANDED_DISMISS_WINDOW_RATIO),
    );
    if (translationY > deepDismissThreshold) {
      return 'dismiss';
    }
    if (translationY > COLLAPSE_TRIGGER_DISTANCE_PX || velocityY > COLLAPSE_TRIGGER_VELOCITY) {
      return 'collapse';
    }
    return 'snap';
  }

  if (!isExpanded && (translationY > DISMISS_TRIGGER_DISTANCE_PX || velocityY > DISMISS_TRIGGER_VELOCITY)) {
    return 'dismiss';
  }

  return 'snap';
}
