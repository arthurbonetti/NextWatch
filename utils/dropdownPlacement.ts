export type DropdownAnchorRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type DropdownVerticalPlacement = 'bottom' | 'top';

export type DropdownPlacementInput = {
  anchor: DropdownAnchorRect;
  viewportWidth: number;
  viewportHeight: number;
  menuHeight: number;
  topInset?: number;
  bottomInset?: number;
  gap?: number;
  horizontalMargin?: number;
};

export type DropdownPlacementResult = {
  placement: DropdownVerticalPlacement;
  left: number;
  width: number;
  top?: number;
  bottom?: number;
  maxHeight: number;
  scrollable: boolean;
};

const DEFAULT_GAP = 6;
const DEFAULT_MARGIN = 12;

/**
 * Calcula a posição e direção ideal (para baixo ou para cima) de um menu flutuante
 * ancorado a um gatilho dentro dos limites seguros da viewport.
 */
export function computeDropdownPlacement(input: DropdownPlacementInput): DropdownPlacementResult {
  const {
    anchor,
    viewportWidth,
    viewportHeight,
    menuHeight,
    gap = DEFAULT_GAP,
    horizontalMargin = DEFAULT_MARGIN,
  } = input;

  const topInset = Math.max(0, input.topInset ?? DEFAULT_MARGIN);
  const bottomInset = Math.max(0, input.bottomInset ?? DEFAULT_MARGIN);

  const maxAvailableWidth = Math.max(0, viewportWidth - horizontalMargin * 2);
  const width = Math.min(Math.max(0, anchor.width), maxAvailableWidth);
  const maxLeft = Math.max(horizontalMargin, viewportWidth - horizontalMargin - width);
  const left = Math.min(Math.max(anchor.x, horizontalMargin), maxLeft);

  const topBoundary = topInset;
  const bottomBoundary = Math.max(topBoundary, viewportHeight - bottomInset);
  const triggerTop = anchor.y;
  const triggerBottom = anchor.y + anchor.height;

  const availableBelow = Math.max(0, bottomBoundary - (triggerBottom + gap));
  const availableAbove = Math.max(0, triggerTop - gap - topBoundary);
  const desiredHeight = Math.max(0, menuHeight);

  const placement: DropdownVerticalPlacement =
    availableBelow >= desiredHeight
      ? 'bottom'
      : availableAbove >= desiredHeight
        ? 'top'
        : availableAbove > availableBelow
          ? 'top'
          : 'bottom';

  if (placement === 'bottom') {
    const top = Math.max(topBoundary, triggerBottom + gap);
    const maxHeight = Math.max(0, bottomBoundary - top);
    return {
      placement: 'bottom',
      left,
      width,
      top,
      maxHeight,
      scrollable: desiredHeight > maxHeight,
    };
  }

  const anchorAboveBottomY = Math.min(bottomBoundary, triggerTop - gap);
  const bottom = Math.max(bottomInset, viewportHeight - anchorAboveBottomY);
  const maxHeight = Math.max(0, anchorAboveBottomY - topBoundary);
  return {
    placement: 'top',
    left,
    width,
    bottom,
    maxHeight,
    scrollable: desiredHeight > maxHeight,
  };
}
