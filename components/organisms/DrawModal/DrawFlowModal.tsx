import { useCallback, useState } from 'react';
import { StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated';

import { AppButton } from '@/components/atoms/AppButton';
import { AppText } from '@/components/atoms/AppText';
import { SpinningIcon } from '@/components/atoms/SpinningIcon';
import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { ConfirmDialog } from '@/components/organisms/ConfirmDialog';
import { DrawFiltersPhase } from '@/components/organisms/DrawModal/DrawFiltersPhase';
import { DrawResultPhase } from '@/components/organisms/DrawModal/DrawResultPhase';
import { DrawRoulettePhase } from '@/components/organisms/DrawModal/DrawRoulettePhase';
import { useTheme } from '@/contexts/ThemeContext';
import type { Subscription } from '@/types/subscription';
import { DrawFiltersState, DrawKindFilter } from '@/hooks/usePersistedDrawFilters';
import type { DrawPhase, SpinSession } from '@/hooks/useRouletteFlow';
import type { TitleRatingSummary } from '@/utils/titleRating';

export type { DrawPhase } from '@/hooks/useRouletteFlow';

type DrawFlowModalProps = {
  visible: boolean;
  phase: DrawPhase;
  spinSession: SpinSession | null;
  incompleteConfirmVisible: boolean;
  activeSubscriptions: Subscription[];
  availableGenres: string[];
  eligibleCount: number | undefined;
  drawCandidatesLoading: boolean;
  drawMessage: string | null;
  isDrawing: boolean;
  watchedCount: number;
  filters: DrawFiltersState;
  enabledServices: string[];
  winnerDuration: string;
  winnerTrailerUrl: string | null;
  isWinnerSaved: boolean;
  isWinnerWatched: boolean;
  canRateWinner: boolean;
  winnerUserRatingSummary?: TitleRatingSummary | null;
  winnerPersonalRating?: number | null;
  onClose: () => void;
  onSelectKind: (kind: DrawKindFilter) => void;
  onToggleGenre: (genre: string) => void;
  onClearGenres: () => void;
  onToggleService: (provider: string) => void;
  onToggleHideWatched: (nextValue: boolean) => void;
  onResetFilters: () => void;
  onDrawPress: () => void;
  onConfirmIncompleteDraw: () => void;
  onCancelIncompleteDraw: () => void;
  onRouletteDone: (spinKey?: number) => void;
  onDrawAnother: () => void;
  onMarkWinnerWatched?: () => void;
  onRateWinner?: () => void;
  onToggleWinnerSaved: () => void;
};

/** O mesmo modal acompanha os filtros, a preparação, o giro e o resultado. */
export function DrawFlowModal({
  visible,
  phase,
  spinSession,
  incompleteConfirmVisible,
  activeSubscriptions,
  availableGenres,
  eligibleCount,
  drawCandidatesLoading,
  drawMessage,
  isDrawing,
  watchedCount,
  filters,
  enabledServices,
  winnerDuration,
  winnerTrailerUrl,
  isWinnerSaved,
  isWinnerWatched,
  canRateWinner,
  winnerUserRatingSummary,
  winnerPersonalRating = null,
  onClose,
  onSelectKind,
  onToggleGenre,
  onClearGenres,
  onToggleService,
  onToggleHideWatched,
  onResetFilters,
  onDrawPress,
  onConfirmIncompleteDraw,
  onCancelIncompleteDraw,
  onRouletteDone,
  onDrawAnother,
  onMarkWinnerWatched,
  onRateWinner,
  onToggleWinnerSaved,
}: DrawFlowModalProps) {
  const reducedMotion = useReducedMotion();
  const { colors } = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  const [expandedSheet, setExpandedSheet] = useState(false);

  if (!visible && expandedSheet) {
    setExpandedSheet(false);
  }

  const defaultSheetHeight = Math.min(Math.round(windowHeight * 0.78), 660);
  const expandedSheetHeight = Math.min(Math.round(windowHeight * 0.92), 780);
  const activeSheetMaxHeight = expandedSheet ? expandedSheetHeight : defaultSheetHeight;

  const handleClose = useCallback(() => {
    setExpandedSheet(false);
    onClose();
  }, [onClose]);

  const handleRequestClose = useCallback(() => {
    if (incompleteConfirmVisible) {
      onCancelIncompleteDraw();
      return;
    }
    if (phase === 'sorteando') {
      onRouletteDone(spinSession?.spinKey);
      return;
    }
    handleClose();
  }, [handleClose, incompleteConfirmVisible, onCancelIncompleteDraw, onRouletteDone, phase, spinSession?.spinKey]);

  return (
    <AnimatedModalShell
      dialogLabel="Roleta de títulos"
      visible={visible}
      variant={phase === 'filtros' ? 'sheet' : 'center'}
      onClose={handleClose}
      onRequestClose={handleRequestClose}
      maxWidth={phase === 'filtros' ? 640 : 440}
      maxHeight={phase === 'filtros' ? activeSheetMaxHeight : Math.round(windowHeight * 0.9)}
      backdropDismissible={phase !== 'sorteando'}
      backdropAccessibilityLabel="Fechar modal de sorteio"
      enableSheetDrag={phase === 'filtros'}
      isExpanded={expandedSheet}
      onSwipeExpandChange={setExpandedSheet}
      onToggleExpand={() => setExpandedSheet((prev) => !prev)}
      handleAccessibilityLabel={
        expandedSheet ? 'Reduzir painel de filtros' : 'Expandir painel de filtros'
      }
      layoutAnimated={phase === 'filtros'}
      overlayChildren={
        <ConfirmDialog
          visible={incompleteConfirmVisible}
          inline
          tone="warning"
          icon="hourglass-top"
          title="Títulos ainda carregando"
          message="Nem todos os títulos foram carregados ainda. Deseja sortear apenas com os disponíveis?"
          confirmLabel="Sortear mesmo assim"
          confirmIcon="auto-awesome"
          cancelAccessibilityLabel="Fechar aviso de carregamento"
          onConfirm={onConfirmIncompleteDraw}
          onCancel={onCancelIncompleteDraw}
        />
      }>
      {phase === 'preparando' && (
        <View style={styles.preparing}>
          <SpinningIcon name="autorenew" size={26} color={colors.accentLink} />
          <AppText peso="forte" accessibilityLiveRegion="polite">Preparando sorteio…</AppText>
          <AppButton titulo="Cancelar" onPress={handleClose} />
        </View>
      )}

      {phase === 'filtros' && (
        <Animated.View
          key="phase-filtros"
          entering={reducedMotion ? undefined : FadeIn.duration(150)}
          style={styles.phaseInner}>
          <DrawFiltersPhase
            activeSubscriptions={activeSubscriptions}
            availableGenres={availableGenres}
            eligibleCount={eligibleCount}
            drawCandidatesLoading={drawCandidatesLoading}
            drawMessage={drawMessage}
            isDrawing={isDrawing}
            watchedCount={watchedCount}
            filters={filters}
            enabledServices={enabledServices}
            onSelectKind={onSelectKind}
            onToggleGenre={onToggleGenre}
            onClearGenres={onClearGenres}
            onToggleService={onToggleService}
            onToggleHideWatched={onToggleHideWatched}
            onResetFilters={onResetFilters}
            onDraw={onDrawPress}
          />
        </Animated.View>
      )}

      {phase === 'sorteando' && spinSession && (
        <Animated.View
          key={`phase-sorteando-${spinSession.spinKey}`}
          entering={reducedMotion ? undefined : FadeIn.duration(150)}>
          <DrawRoulettePhase
            winner={spinSession.winner}
            candidates={spinSession.candidates}
            eligibleCount={spinSession.eligibleCount}
            spinKey={spinSession.spinKey}
            onFinish={onRouletteDone}
            onSkip={onRouletteDone}
          />
        </Animated.View>
      )}

      {phase === 'resultado' && spinSession && (
        <Animated.View
          key={`phase-resultado-${spinSession.winner.id}-${spinSession.spinKey}`}
          entering={reducedMotion ? undefined : FadeIn.duration(160)}
          style={styles.resultInner}>
          <DrawResultPhase
            title={spinSession.winner}
            duration={winnerDuration}
            trailerUrl={winnerTrailerUrl}
            saved={isWinnerSaved}
            watched={isWinnerWatched}
            userRatingSummary={winnerUserRatingSummary}
            personalRating={winnerPersonalRating}
            canRate={canRateWinner}
            activeSubscriptions={activeSubscriptions}
            enabledServices={enabledServices}
            canDrawAnother={spinSession.eligibleCount > 1}
            onClose={handleClose}
            onToggleSave={onToggleWinnerSaved}
            onMarkWatched={onMarkWinnerWatched}
            onPressRate={onRateWinner}
            onDrawAnother={onDrawAnother}
          />
        </Animated.View>
      )}
    </AnimatedModalShell>
  );
}

const styles = StyleSheet.create({
  preparing: { alignItems: 'center', gap: 14 },
  phaseInner: {
    flexShrink: 1,
  },
  resultInner: {
    maxHeight: '100%',
  },
});
