import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Redirect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  KeyboardAvoidingView,
  Linking,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Platform,
  Pressable,
  ScrollView,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppText } from '@/components/atoms/AppText';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { PROFILE_AVATAR_BORDER_WIDTH, PROFILE_AVATAR_SIZE, UserAvatar } from '@/components/atoms/UserAvatar';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { AvatarPickerSection } from '@/components/organisms/Profile/AvatarPickerSection';
import { PasswordChangeSection } from '@/components/organisms/Profile/PasswordChangeSection';
import { ProfileDetailsForm } from '@/components/organisms/Profile/ProfileDetailsForm';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { getAvatarPresetById, type AvatarPresetId } from '@/constants/avatars';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { useProfile } from '@/hooks/useProfile';
import { pickAvatarAssetFromLibrary } from '@/services/avatarPickerService';
import {
  getPasswordValidationError,
  MAX_NAME_LENGTH,
  MIN_LOGIN_PASSWORD_LENGTH,
  MIN_NAME_LENGTH,
  type AuthUser,
  type PendingAvatarUpload,
} from '@/types/auth';
import { triggerSelectionHaptic } from '@/utils/haptics';

type AvatarChoice =
  | { type: 'preset'; preset: AvatarPresetId }
  | { type: 'custom'; upload: PendingAvatarUpload }
  | { type: 'initials' };

export default function EditProfileScreen() {
  const { user, authReady, isPasswordRecovery } = useAuth();
  if (!authReady) return null;
  if (isPasswordRecovery) return <Redirect href="/(auth)/reset-password" />;
  if (!user) return <Redirect href="/(auth)/login" />;
  return <EditProfileForm key={user.id} user={user} />;
}

function EditProfileForm({ user }: { user: AuthUser }) {
  const { isConnected, updatePassword } = useAuth();
  const {
    profile, isLoading, isProfileReady, isProfileError,
    updateProfile, refreshProfile, refreshAvatarUrl, prepareAvatarUpload,
  } = useProfile();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [passwordSectionOpen, setPasswordSectionOpen] = useState(false);

  const [editedName, setEditedName] = useState<string | null>(null);
  const [avatarChoice, setAvatarChoice] = useState<AvatarChoice | null>(null);
  const [isPickingImage, setIsPickingImage] = useState(false);
  const [pickerError, setPickerError] = useState('');
  const [pickerNeedsSettings, setPickerNeedsSettings] = useState(false);
  const [nameError, setNameError] = useState('');
  const [isSavingProfile, setIsSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState('');
  const [profileSuccess, setProfileSuccess] = useState('');

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [currentPasswordError, setCurrentPasswordError] = useState('');
  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [isSavingPassword, setIsSavingPassword] = useState(false);
  const [passwordError, setPasswordError] = useState('');
  const [passwordSuccess, setPasswordSuccess] = useState('');
  const [scrolled, setScrolled] = useState(false);

  const handleScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const isScrolled = event.nativeEvent.contentOffset.y > 6;
    setScrolled((prev) => (prev === isScrolled ? prev : isScrolled));
  }, []);

  const currentProfileName = profile?.name ?? user.name;
  const currentAvatarType = profile?.avatarType ?? 'initials';
  const currentAvatarPreset = profile?.avatarPreset ?? null;
  const currentAvatarUrl = profile?.avatarUrl ?? null;

  const name = editedName ?? currentProfileName;
  const avatarType = avatarChoice?.type ?? currentAvatarType;
  const avatarPreset = avatarChoice ? (avatarChoice.type === 'preset' ? avatarChoice.preset : null) : currentAvatarPreset;
  const pendingUpload = avatarChoice?.type === 'custom' ? avatarChoice.upload : null;
  const previewAvatarUrl = avatarType === 'custom' ? (pendingUpload?.uri ?? currentAvatarUrl) : null;
  const activePreset = avatarType === 'preset' ? getAvatarPresetById(avatarPreset) : null;

  const trimmedName = name.trim().slice(0, MAX_NAME_LENGTH);
  const hasProfileChanges =
    trimmedName !== currentProfileName ||
    avatarType !== currentAvatarType ||
    (avatarType === 'preset' && avatarPreset !== currentAvatarPreset) ||
    (avatarType === 'custom' && pendingUpload !== null);

  const handleSelectPreset = (presetId: AvatarPresetId) => {
    triggerSelectionHaptic();
    setAvatarChoice({ type: 'preset', preset: presetId });
    setPickerError('');
    setPickerNeedsSettings(false);
    setProfileError('');
    setProfileSuccess('');
  };

  const handleUseInitials = () => {
    triggerSelectionHaptic();
    setAvatarChoice({ type: 'initials' });
    setPickerError('');
    setPickerNeedsSettings(false);
    setProfileError('');
    setProfileSuccess('');
  };

  const handleOpenSettings = () => {
    void Linking.openSettings().catch(() => {
      setPickerError('Abra os Ajustes do aparelho e permita o acesso às fotos e arquivos do NextWatch.');
    });
  };

  const handlePickImage = async () => {
    if (!isProfileReady || isPickingImage || isSavingProfile) return;
    setPickerError('');
    setPickerNeedsSettings(false);
    setProfileError('');
    setProfileSuccess('');
    setIsPickingImage(true);

    try {
      const picked = await pickAvatarAssetFromLibrary();
      if (picked.status === 'canceled') {
        return;
      }
      if (picked.status === 'error') {
        setPickerError(picked.error);
        setPickerNeedsSettings(Boolean(picked.needsSettings));
        return;
      }

      const prepared = await prepareAvatarUpload(picked.asset);
      if (!prepared.ok) {
        setPickerError(prepared.error);
        return;
      }

      triggerSelectionHaptic();
      setAvatarChoice({ type: 'custom', upload: prepared.upload });
    } catch {
      setPickerError('Não foi possível carregar a imagem selecionada. Tente outra foto.');
    } finally {
      setIsPickingImage(false);
    }
  };

  const handleSaveProfile = async () => {
    if (!isProfileReady || isSavingProfile || !hasProfileChanges) return;
    setProfileError('');
    setProfileSuccess('');

    if (trimmedName.length < MIN_NAME_LENGTH) {
      setNameError(`Informe seu nome (pelo menos ${MIN_NAME_LENGTH} caracteres).`);
      setProfileError(`Informe um nome válido (pelo menos ${MIN_NAME_LENGTH} caracteres).`);
      return;
    }
    setNameError('');

    setIsSavingProfile(true);
    try {
      await updateProfile(avatarChoice
        ? { name: trimmedName, avatarType, avatarPreset, pendingUpload }
        : { name: trimmedName });
      setAvatarChoice(null);
      setEditedName(null);
      setProfileSuccess('Alterações do perfil salvas!');
    } catch (error) {
      setProfileError(
        error instanceof Error
          ? error.message
          : 'Não foi possível salvar suas alterações. Tente novamente.',
      );
    } finally {
      setIsSavingProfile(false);
    }
  };

  const handleUpdatePassword = async () => {
    if (isSavingPassword) return;
    setPasswordError('');
    setPasswordSuccess('');

    const validCurrent = currentPassword.length >= MIN_LOGIN_PASSWORD_LENGTH;
    const newPasswordValidationError = getPasswordValidationError(newPassword);
    const validNew = newPasswordValidationError === null;
    const isDifferent = validNew && newPassword !== currentPassword;
    const passwordsMatch = newPassword === confirmPassword;

    setCurrentPasswordError(validCurrent ? '' : 'Informe sua senha atual.');
    setNewPasswordError(
      newPasswordValidationError
        ? newPasswordValidationError
        : !isDifferent
          ? 'A nova senha deve ser diferente da senha atual.'
          : '',
    );
    setConfirmPasswordError(passwordsMatch ? '' : 'As senhas não coincidem.');

    if (!validCurrent || !validNew || !isDifferent || !passwordsMatch) {
      return;
    }

    setIsSavingPassword(true);
    try {
      await updatePassword({
        currentPassword,
        newPassword,
      });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setPasswordSuccess('Senha atualizada com sucesso!');
    } catch (error) {
      setPasswordError(
        error instanceof Error
          ? error.message
          : 'Não foi possível atualizar sua senha. Tente novamente.',
      );
    } finally {
      setIsSavingPassword(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScreenHeader
        title="Editar perfil"
        showBack
        fallbackHref="/(tabs)/profile"
        scrolled={scrolled}
      />
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          onScroll={handleScroll}
          scrollEventThrottle={16}
          contentContainerStyle={styles.container}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}>
          {isConnected === false && (
            <FadeInBlock delay={15}>
              <StatusFeedbackBanner
                tone="warning"
                message="Sem conexão com a internet. Conecte-se para salvar alterações no perfil ou na senha."
              />
            </FadeInBlock>
          )}

          {!isProfileReady && (
            isLoading ? (
              <AppText accessibilityLiveRegion="polite">Carregando seu perfil…</AppText>
            ) : (
              <View>
                <StatusFeedbackBanner
                  tone="error"
                  message={isProfileError ? 'Não foi possível carregar seu perfil.' : 'Seu perfil ainda não está disponível.'}
                />
                <AppButton titulo="Tentar novamente" onPress={refreshProfile} />
              </View>
            )
          )}

          <FadeInBlock delay={35}>
            <ProfileDetailsForm
              name={name}
              email={user.email}
              nameError={nameError}
              profileError={profileError}
              profileSuccess={profileSuccess}
              hasProfileChanges={isProfileReady && hasProfileChanges}
              isSavingProfile={isSavingProfile}
              isConnected={isConnected}
              topSlot={
                <View style={styles.avatarHeaderSection}>
                  <UserAvatar
                    size={PROFILE_AVATAR_SIZE}
                    name={name || currentProfileName}
                    avatarType={avatarType}
                    avatarPreset={avatarPreset}
                    avatarUrl={previewAvatarUrl}
                    onImageError={pendingUpload ? undefined : refreshAvatarUrl}
                    borderWidth={PROFILE_AVATAR_BORDER_WIDTH}
                    borderColor={activePreset?.accentColor ?? colors.avatarBorder}
                  />
                  <Pressable
                    disabled={!isProfileReady}
                    onPress={() => {
                      triggerSelectionHaptic();
                      setAvatarPickerOpen((prev) => !prev);
                    }}
                    style={({ pressed }) => [styles.avatarToggleBtn, !isProfileReady && styles.disabled, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityState={{ disabled: !isProfileReady, expanded: isProfileReady && avatarPickerOpen }}
                    accessibilityLabel={avatarPickerOpen ? 'Ocultar opções de avatar' : 'Alterar avatar'}>
                    <MaterialIcons name="photo-camera" size={16} color={colors.accentLink} />
                    <AppText tipo="legenda" peso="forte" style={styles.avatarToggleText}>
                      {avatarPickerOpen ? 'Ocultar opções de avatar' : 'Alterar avatar'}
                    </AppText>
                    <MaterialIcons
                      name={avatarPickerOpen ? 'expand-less' : 'expand-more'}
                      size={18}
                      color={colors.accentLink}
                    />
                  </Pressable>
                  <CollapsibleSection expanded={isProfileReady && avatarPickerOpen}>
                    <AvatarPickerSection
                      embedded
                      displayName={name || currentProfileName}
                      avatarType={avatarType}
                      avatarPreset={avatarPreset}
                      previewAvatarUrl={previewAvatarUrl}
                      isPickingImage={isPickingImage}
                      isSavingProfile={isSavingProfile}
                      pickerError={pickerError}
                      onOpenSettings={pickerNeedsSettings ? handleOpenSettings : undefined}
                      onPickImage={() => {
                        void handlePickImage();
                      }}
                      onUseInitials={handleUseInitials}
                      onSelectPreset={handleSelectPreset}
                    />
                  </CollapsibleSection>
                </View>
              }
              onChangeName={(value) => {
                setEditedName(value);
                setNameError('');
                setProfileError('');
                setProfileSuccess('');
              }}
              onSaveProfile={() => {
                void handleSaveProfile();
              }}
            />
          </FadeInBlock>

          <FadeInBlock delay={70}>
            <PasswordChangeSection
              currentPassword={currentPassword}
              newPassword={newPassword}
              confirmPassword={confirmPassword}
              currentPasswordError={currentPasswordError}
              newPasswordError={newPasswordError}
              confirmPasswordError={confirmPasswordError}
              passwordError={passwordError}
              passwordSuccess={passwordSuccess}
              isSavingPassword={isSavingPassword}
              isConnected={isConnected}
              expanded={passwordSectionOpen}
              onToggleExpanded={() => {
                triggerSelectionHaptic();
                setPasswordSectionOpen((prev) => !prev);
              }}
              onChangeCurrentPassword={(value) => {
                setCurrentPassword(value);
                setCurrentPasswordError('');
                setPasswordError('');
                setPasswordSuccess('');
              }}
              onChangeNewPassword={(value) => {
                setNewPassword(value);
                setNewPasswordError('');
                setPasswordError('');
                setPasswordSuccess('');
              }}
              onChangeConfirmPassword={(value) => {
                setConfirmPassword(value);
                setConfirmPasswordError('');
                setPasswordError('');
                setPasswordSuccess('');
              }}
              onSubmit={() => {
                void handleUpdatePassword();
              }}
            />
          </FadeInBlock>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bgPrimary,
  },
  keyboardView: {
    flex: 1,
  },
  container: {
    width: '100%' as const,
    maxWidth: 640,
    alignSelf: 'center' as const,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 42,
    gap: 16,
  },
  disabled: { opacity: 0.5 },
  pressed: {
    opacity: 0.85,
  },
  avatarHeaderSection: {
    alignItems: 'center' as const,
    paddingBottom: 16,
    marginBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: theme.colors.borderSubtle,
  },
  avatarToggleBtn: {
    minHeight: theme.touchTarget.min,
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 6,
    marginTop: 12,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    backgroundColor: theme.colors.bgSurfaceAlt,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
  },
  avatarToggleText: {
    color: theme.colors.accentLink,
    fontSize: 13,
  },
});
