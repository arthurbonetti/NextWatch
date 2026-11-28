import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppText } from '@/components/atoms/AppText';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { OnboardingStepHeader } from '@/components/organisms/OnboardingStepHeader';
import { AvatarPickerSection } from '@/components/organisms/Profile/AvatarPickerSection';
import type { AvatarPresetId, AvatarType } from '@/constants/avatars';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useThemedStyles } from '@/contexts/ThemeContext';
import { useProfile } from '@/hooks/useProfile';
import { pickAvatarAssetFromLibrary } from '@/services/avatarPickerService';
import type { PendingAvatarUpload } from '@/types/auth';
import { triggerSelectionHaptic } from '@/utils/haptics';
import { extractFirstName } from '@/utils/onboarding';

type AvatarSnapshot = {
  userId: string;
  avatarType: AvatarType;
  avatarPreset: AvatarPresetId | null;
  avatarPath: string | null;
};

export default function OnboardingAvatarScreen() {
  const { user, isConnected } = useAuth();
  const { profile, updateProfile, prepareAvatarUpload } = useProfile();
  const styles = useThemedStyles(createStyles);

  const [avatarType, setAvatarType] = useState<AvatarType>(profile?.avatarType ?? 'initials');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPresetId | null>(profile?.avatarPreset ?? null);
  const [pendingUpload, setPendingUpload] = useState<PendingAvatarUpload | null>(null);
  const [isPickingImage, setIsPickingImage] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  const syncedSnapshotRef = useRef<AvatarSnapshot | null>(
    profile
      ? {
          userId: profile.userId,
          avatarType: profile.avatarType,
          avatarPreset: profile.avatarPreset,
          avatarPath: profile.avatarPath,
        }
      : null,
  );

  useEffect(() => {
    if (!profile) {
      syncedSnapshotRef.current = null;
      return;
    }

    const prev = syncedSnapshotRef.current;
    const isDifferentUser = !prev || prev.userId !== profile.userId;
    const hasNoLocalEdits =
      prev !== null &&
      avatarType === prev.avatarType &&
      avatarPreset === prev.avatarPreset &&
      pendingUpload === null;

    if (isDifferentUser || hasNoLocalEdits) {
      setAvatarType(profile.avatarType);
      setAvatarPreset(profile.avatarPreset);
      setPendingUpload(null);
      syncedSnapshotRef.current = {
        userId: profile.userId,
        avatarType: profile.avatarType,
        avatarPreset: profile.avatarPreset,
        avatarPath: profile.avatarPath,
      };
    }
  }, [avatarPreset, avatarType, pendingUpload, profile]);

  const currentProfileName = profile?.name ?? user?.name ?? 'Usuário';
  const currentAvatarType = profile?.avatarType ?? 'initials';
  const currentAvatarPreset = profile?.avatarPreset ?? null;
  const currentAvatarUrl = profile?.avatarUrl ?? null;

  const previewAvatarUrl = avatarType === 'custom' ? (pendingUpload?.uri ?? currentAvatarUrl) : null;
  const hasProfileChanges =
    avatarType !== currentAvatarType ||
    (avatarType === 'preset' && avatarPreset !== currentAvatarPreset) ||
    (avatarType === 'custom' && pendingUpload !== null);

  const firstName = extractFirstName(currentProfileName);
  const headerSubtitle = firstName
    ? `Olá, ${firstName}! Escolha um avatar cinematográfico, envie uma foto ou use sua inicial.`
    : 'Escolha um avatar cinematográfico, envie uma foto ou use sua inicial.';

  const handleSelectPreset = (presetId: AvatarPresetId) => {
    triggerSelectionHaptic();
    setAvatarType('preset');
    setAvatarPreset(presetId);
    setPendingUpload(null);
    setPickerError('');
    setSaveError('');
  };

  const handleUseInitials = () => {
    triggerSelectionHaptic();
    setAvatarType('initials');
    setAvatarPreset(null);
    setPendingUpload(null);
    setPickerError('');
    setSaveError('');
  };

  const handlePickImage = async () => {
    if (isPickingImage || isSaving) return;
    setPickerError('');
    setSaveError('');
    setIsPickingImage(true);

    try {
      const picked = await pickAvatarAssetFromLibrary();
      if (picked.status === 'canceled') return;
      if (picked.status === 'error') {
        setPickerError(picked.error);
        return;
      }

      const prepared = await prepareAvatarUpload(picked.asset);
      if (!prepared.ok) {
        setPickerError(prepared.error);
        return;
      }

      triggerSelectionHaptic();
      setPendingUpload(prepared.upload);
      setAvatarType('custom');
      setAvatarPreset(null);
    } catch {
      setPickerError('Não foi possível carregar a imagem selecionada. Tente outra foto.');
    } finally {
      setIsPickingImage(false);
    }
  };

  const handleSkipToTheme = () => {
    if (isSaving) return;
    router.push('/onboarding/theme');
  };

  const handleContinue = async () => {
    if (isSaving || isPickingImage) return;
    setSaveError('');

    if (!hasProfileChanges) {
      router.push('/onboarding/theme');
      return;
    }

    setIsSaving(true);
    try {
      await updateProfile({
        name: currentProfileName,
        avatarType,
        avatarPreset: avatarType === 'preset' ? avatarPreset : null,
        pendingUpload: avatarType === 'custom' ? pendingUpload : null,
      });
      setPendingUpload(null);
      router.push('/onboarding/theme');
    } catch (error) {
      setSaveError(
        error instanceof Error
          ? error.message
          : 'Não foi possível salvar seu ícone agora. Tente novamente ou escolha depois.',
      );
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <View style={styles.container}>
          <OnboardingStepHeader
            currentStep={1}
            totalSteps={3}
            eyebrow="PASSO 1 DE 3 · PERFIL"
            title="Escolha seu ícone de perfil"
            subtitle={headerSubtitle}
            rightActionLabel="Pular"
            onRightActionPress={handleSkipToTheme}
            rightActionDisabled={isSaving}
          />

          {isConnected === false ? (
            <FadeInBlock delay={15}>
              <StatusFeedbackBanner
                tone="warning"
                message="Você está sem conexão no momento. Ainda é possível avançar e personalizar seu ícone depois no perfil."
                style={styles.bannerSpacing}
              />
            </FadeInBlock>
          ) : null}

          <FadeInBlock delay={35}>
            <AvatarPickerSection
              showHeader={false}
              displayName={currentProfileName}
              avatarType={avatarType}
              avatarPreset={avatarPreset}
              previewAvatarUrl={previewAvatarUrl}
              isPickingImage={isPickingImage}
              isSavingProfile={isSaving}
              pickerError={pickerError}
              onPickImage={() => {
                void handlePickImage();
              }}
              onUseInitials={handleUseInitials}
              onSelectPreset={handleSelectPreset}
            />
          </FadeInBlock>

          {saveError ? (
            <StatusFeedbackBanner
              tone="error"
              title="Não foi possível salvar seu ícone"
              message={saveError}
              onRetry={() => {
                void handleContinue();
              }}
              style={styles.errorBannerSpacing}
            />
          ) : null}

          <View style={styles.actionsBlock}>
            <AppButton
              titulo={isSaving ? 'Salvando ícone…' : 'Continuar'}
              onPress={() => {
                void handleContinue();
              }}
              disabled={isSaving || isPickingImage}
              estilo={styles.primaryButton}
            />

            <Pressable
              onPress={handleSkipToTheme}
              disabled={isSaving}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Escolher ícone depois"
              accessibilityState={{ disabled: isSaving }}
              style={({ pressed }) => [
                styles.secondaryButton,
                isSaving && styles.disabledAction,
                pressed && !isSaving && styles.pressed,
              ]}>
              <AppText tipo="legenda" peso="forte" style={styles.secondaryButtonText}>
                Escolher depois
              </AppText>
            </Pressable>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bgPrimary,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center' as const,
  },
  container: {
    width: '100%' as const,
    maxWidth: 480,
    alignSelf: 'center' as const,
    paddingHorizontal: 20,
    paddingTop: 14,
    paddingBottom: 28,
  },
  bannerSpacing: {
    marginBottom: 14,
  },
  errorBannerSpacing: {
    marginTop: 14,
  },
  actionsBlock: {
    marginTop: 18,
    gap: 8,
  },
  primaryButton: {
    borderRadius: 14,
  },
  secondaryButton: {
    minHeight: 42,
    borderRadius: 12,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  secondaryButtonText: {
    color: theme.colors.accentLink,
    fontSize: 13.5,
  },
  disabledAction: {
    opacity: 0.45,
  },
  pressed: {
    opacity: 0.8,
  },
});
