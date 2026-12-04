import { StyleSheet } from 'react-native';

import { type Theme, withAlpha } from '@/constants/theme';

export const createStyles = (theme: Theme) => ({
  root: {
    flex: 1,
  },
  backdropContainer: {
    ...StyleSheet.absoluteFill,
  },
  backdropScrim: {
    backgroundColor: theme.colors.backdropOverlay,
  },
  backdropScrimSolid: {
    backgroundColor: theme.isDark
      ? theme.colors.backdropDark
      : withAlpha(theme.colors.navy, 0.68),
  },
  stage: {
    flex: 1,
  },
  stageBottom: {
    justifyContent: 'flex-end' as const,
  },
  stageCenter: {
    justifyContent: 'center' as const,
    alignItems: 'center' as const,
    paddingHorizontal: theme.spacing.xxl,
  },
  layoutWrapper: {
    width: '100%' as const,
    alignSelf: 'center' as const,
    flexShrink: 1,
    minHeight: 0,
  },
  sheetContainer: {
    flexShrink: 1,
    minHeight: 0,
    width: '100%' as const,
    alignSelf: 'center' as const,
    backgroundColor: theme.colors.bgSurface,
    borderTopLeftRadius: theme.radius.sheet,
    borderTopRightRadius: theme.radius.sheet,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderColor: theme.colors.borderSubtle,
    paddingHorizontal: theme.spacing.s22,
    overflow: 'hidden' as const,
  },
  centerContainer: {
    flexShrink: 1,
    minHeight: 0,
    width: '100%' as const,
  },
  scrollBody: {
    flexGrow: 0,
    flexShrink: 1,
    minHeight: 0,
  },
  dragZone: {
    paddingTop: theme.spacing.lg,
    paddingBottom: theme.spacing.base,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  sheetHandle: {
    width: 42,
    height: 4,
    borderRadius: theme.radius.full,
    backgroundColor: theme.colors.handle,
  },
});
