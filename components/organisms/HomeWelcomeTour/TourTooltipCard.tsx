import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { type LayoutChangeEvent, Pressable, View } from 'react-native';

import { AppIcon } from '@/components/atoms/AppIcon';
import { AppText } from '@/components/atoms/AppText';
import { SpinningIcon } from '@/components/atoms/SpinningIcon';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import {
  type computeTooltipLayout,
  HOME_TOUR_STEPS,
  type HomeTourStepDefinition,
} from '@/utils/welcomeTour';

import { createStyles } from './styles';

type TourTooltipCardProps = {
  activeStep: HomeTourStepDefinition;
  tooltipLayout: ReturnType<typeof computeTooltipLayout>;
  tooltipCardWidth: number;
  activeSubscriptionsCount: number;
  availableTitlesCount: number;
  isCatalogLoading: boolean;
  onLayout: (event: LayoutChangeEvent) => void;
  onNext: () => void;
  onPrev: () => void;
  onSkipStep: () => void;
  onSkipAll: () => void;
  onOpenAddStreaming: () => void;
  onOpenFirstDraw: () => void;
};

export function TourTooltipCard({
  activeStep,
  tooltipLayout,
  tooltipCardWidth,
  activeSubscriptionsCount,
  availableTitlesCount,
  isCatalogLoading,
  onLayout,
  onNext,
  onPrev,
  onSkipStep,
  onSkipAll,
  onOpenAddStreaming,
  onOpenFirstDraw,
}: TourTooltipCardProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const renderSpotlightDescription = (step: HomeTourStepDefinition): string => {
    if (step.id === 'first-draw') {
      if (activeSubscriptionsCount === 0) {
        return 'Ative pelo menos um serviço de streaming para liberar a Roleta de Curadoria, ou conclua o guia para explorar o app.';
      }
      if (!isCatalogLoading && availableTitlesCount === 0) {
        return 'Não encontramos títulos carregados para os streamings atuais no momento. Você pode adicionar outro serviço ou concluir o guia.';
      }
    }
    return step.description;
  };

  const renderStepActions = (step: HomeTourStepDefinition) => {
    if (step.id === 'streaming') {
      if (activeSubscriptionsCount > 0) {
        return (
          <View style={styles.interactiveActions}>
            <View style={styles.successPill}>
              <MaterialIcons name="check-circle" size={16} color={colors.badgeSuccessText} />
              <AppText tipo="legenda" peso="forte" style={styles.successPillText}>
                {activeSubscriptionsCount === 1
                  ? '1 streaming ativo'
                  : `${activeSubscriptionsCount} streamings ativos`}
              </AppText>
            </View>

            <View style={styles.footerRow}>
              <Pressable
                onPress={onPrev}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityLabel="Voltar para o passo anterior"
                style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
                <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
                <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
                  Voltar
                </AppText>
              </Pressable>

              <Pressable
                onPress={onNext}
                accessibilityRole="button"
                accessibilityLabel="Próximo: sortear"
                style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
                <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                  Próximo: sortear
                </AppText>
                <MaterialIcons name="arrow-forward" size={16} color={colors.textOnAccent} />
              </Pressable>
            </View>

            <Pressable
              onPress={onOpenAddStreaming}
              hitSlop={6}
              accessibilityRole="button"
              style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
              <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
                Adicionar outro streaming
              </AppText>
            </Pressable>
          </View>
        );
      }

      return (
        <View style={styles.interactiveActions}>
          <View style={styles.footerRow}>
            <Pressable
              onPress={onPrev}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o passo anterior"
              style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
              <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
              <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
                Voltar
              </AppText>
            </Pressable>

            <Pressable
              onPress={onOpenAddStreaming}
              accessibilityRole="button"
              accessibilityLabel="Adicionar streaming"
              style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
              <MaterialIcons name="add-circle-outline" size={16} color={colors.textOnAccent} />
              <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                Adicionar streaming
              </AppText>
            </Pressable>
          </View>

          <Pressable
            onPress={onSkipStep}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel="Pular etapa de adicionar streaming"
            style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
            <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
              Pular etapa
            </AppText>
          </Pressable>
        </View>
      );
    }

    if (step.id === 'first-draw') {
      const canSpinNow = activeSubscriptionsCount > 0 && availableTitlesCount > 0;
      const isLoadingCatalog =
        activeSubscriptionsCount > 0 && isCatalogLoading && availableTitlesCount === 0;

      return (
        <View style={styles.interactiveActions}>
          <View style={styles.footerRow}>
            <Pressable
              onPress={onPrev}
              hitSlop={6}
              accessibilityRole="button"
              accessibilityLabel="Voltar para o passo anterior"
              style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
              <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
              <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
                Voltar
              </AppText>
            </Pressable>

            {canSpinNow ? (
              <Pressable
                onPress={onOpenFirstDraw}
                accessibilityRole="button"
                accessibilityLabel="Fazer primeiro sorteio"
                style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
                <MaterialIcons name="casino" size={16} color={colors.textOnAccent} />
                <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                  Fazer 1º sorteio
                </AppText>
              </Pressable>
            ) : isLoadingCatalog ? (
              <View style={styles.disabledActionBtn}>
                <SpinningIcon name="autorenew" size={15} color={colors.buttonDisabledText} />
                <AppText tipo="legenda" peso="forte" style={styles.disabledActionText}>
                  Carregando catálogo…
                </AppText>
              </View>
            ) : (
              <Pressable
                onPress={onOpenAddStreaming}
                accessibilityRole="button"
                accessibilityLabel={
                  activeSubscriptionsCount === 0
                    ? 'Adicionar streaming'
                    : 'Adicionar outro streaming'
                }
                style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
                <MaterialIcons name="add-circle-outline" size={16} color={colors.textOnAccent} />
                <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
                  {activeSubscriptionsCount === 0
                    ? 'Adicionar streaming'
                    : 'Adicionar outro streaming'}
                </AppText>
              </Pressable>
            )}
          </View>

          <Pressable
            onPress={onSkipAll}
            hitSlop={6}
            accessibilityRole="button"
            accessibilityLabel={canSpinNow ? 'Concluir sem sortear' : 'Concluir guia'}
            style={({ pressed }) => [styles.secondaryLinkBtn, pressed && styles.pressed]}>
            <AppText tipo="legenda" peso="forte" style={styles.secondaryLinkText}>
              {canSpinNow ? 'Concluir sem sortear' : 'Concluir guia'}
            </AppText>
          </Pressable>
        </View>
      );
    }

    return (
      <View style={styles.footerRow}>
        <Pressable
          onPress={onPrev}
          hitSlop={6}
          accessibilityRole="button"
          accessibilityLabel="Voltar para o passo anterior"
          style={({ pressed }) => [styles.ghostBtn, pressed && styles.pressed]}>
          <MaterialIcons name="arrow-back" size={16} color={colors.textSecondary} />
          <AppText tipo="legenda" peso="forte" style={styles.ghostBtnText}>
            Voltar
          </AppText>
        </Pressable>

        <Pressable
          onPress={onNext}
          accessibilityRole="button"
          accessibilityLabel="Próximo passo"
          style={({ pressed }) => [styles.accentBtn, pressed && styles.pressed]}>
          <AppText tipo="legenda" peso="forte" style={styles.accentBtnText}>
            Próximo
          </AppText>
          <MaterialIcons name="arrow-forward" size={16} color={colors.textOnAccent} />
        </Pressable>
      </View>
    );
  };

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.tooltipCard,
        {
          width: tooltipCardWidth,
          top: tooltipLayout.top,
          left: tooltipLayout.left,
        },
      ]}>
      {tooltipLayout.showArrow && tooltipLayout.placement === 'below' ? (
        <View
          style={[
            styles.tooltipArrowTop,
            { left: tooltipLayout.arrowLeft, pointerEvents: 'none' },
          ]}
        />
      ) : null}

      <View style={styles.tooltipTopRow}>
        <View
          style={styles.progressTrack}
          accessibilityRole="progressbar"
          accessibilityValue={{
            min: 1,
            max: HOME_TOUR_STEPS.length,
            now: activeStep.stepNumber,
          }}>
          {HOME_TOUR_STEPS.map((item) => {
            const active = item.stepNumber <= activeStep.stepNumber;
            return (
              <View
                key={item.id}
                style={[
                  styles.progressSegment,
                  active ? styles.progressSegmentActive : styles.progressSegmentIdle,
                ]}
              />
            );
          })}
        </View>

        <Pressable
          onPress={onSkipAll}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel="Pular tutorial"
          style={({ pressed }) => [styles.skipTopBtn, pressed && styles.pressed]}>
          <AppText tipo="legenda" peso="forte" style={styles.skipTopText}>
            Pular
          </AppText>
        </Pressable>
      </View>

      <View style={styles.tooltipEyebrowRow}>
        <AppIcon name={activeStep.icon} size={15} color={colors.accentLink} />
        <AppText tipo="legenda" peso="forte" style={styles.tooltipEyebrow}>
          {activeStep.eyebrow}
        </AppText>
      </View>

      <AppText tipo="subtitulo" familia="editorial" peso="forte" style={styles.tooltipTitle}>
        {activeStep.title}
      </AppText>

      <AppText tipo="legenda" style={styles.tooltipDescription}>
        {renderSpotlightDescription(activeStep)}
      </AppText>

      {renderStepActions(activeStep)}

      {tooltipLayout.showArrow && tooltipLayout.placement === 'above' ? (
        <View
          style={[
            styles.tooltipArrowBottom,
            { left: tooltipLayout.arrowLeft, pointerEvents: 'none' },
          ]}
        />
      ) : null}
    </View>
  );
}
