import { useSafeAreaInsets } from 'react-native-safe-area-context';

export const TAB_BAR_GAP = 8;
export const TAB_BAR_ITEM_HEIGHT = 48;
export const TAB_BAR_VERTICAL_PADDING = 3;
export const TAB_BAR_HEIGHT = TAB_BAR_ITEM_HEIGHT + (TAB_BAR_VERTICAL_PADDING + 1) * 2;

export function useTabBarClearance() {
  const { bottom } = useSafeAreaInsets();
  return bottom + TAB_BAR_GAP + TAB_BAR_HEIGHT + 16;
}
