import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Redirect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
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

import { AppText } from '@/components/atoms/AppText';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { FadeInBlock } from '@/components/atoms/FadeInBlock';
import { UserAvatar } from '@/components/atoms/UserAvatar';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { AvatarPickerSection } from '@/components/organisms/Profile/AvatarPickerSection';
import { PasswordChangeSection } from '@/components/organisms/Profile/PasswordChangeSection';
import { ContentRatingSection } from '@/components/organisms/Profile/ContentRatingSection';
import { ProfileDetailsForm } from '@/components/organisms/Profile/ProfileDetailsForm';
import { ScreenHeader } from '@/components/organisms/ScreenHeader';
import { getAvatarPresetById, type AvatarPresetId, type AvatarType } from '@/constants/avatars';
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
  type PendingAvatarUpload,
} from '@/types/auth';
import { triggerSelectionHaptic } from '@/utils/haptics';

type ProfileSnapshot = {
  userId: string;
  name: string;
  avatarType: AvatarType;
  avatarPreset: AvatarPresetId | null;
  avatarPath: string | null;
};

export default function EditProfileScreen() {
  const { user, authReady, isPasswordRecovery, isConnected, updatePassword } = useAuth();
  const { profile, updateProfile, prepareAvatarUpload } = useProfile();
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const [avatarPickerOpen, setAvatarPickerOpen] = useState(false);
  const [passwordSectionOpen, setPasswordSectionOpen] = useState(false);

  const [name, setName] = useState(profile?.name ?? user?.name ?? '');
  const [avatarType, setAvatarType] = useState<AvatarType>(profile?.avatarType ?? 'initials');
  const [avatarPreset, setAvatarPreset] = useState<AvatarPresetId | null>(profile?.avatarPreset ?? null);
  const [pendingUpload, setPendingUpload] = useState<PendingAvatarUpload | null>(null);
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

  const syncedSnapshotRef = useRef<ProfileSnapshot | null>(
    profile
      ? {
          userId: profile.userId,
          name: profile.name,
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
      name === prev.name &&
      avatarType === prev.avatarType &&
      avatarPreset === prev.avatarPreset &&
      pendingUpload === null;

    if (isDifferentUser || hasNoLocalEdits) {
      setName(profile.name);
      setAvatarType(profile.avatarType);
      setAvatarPreset(profile.avatarPreset);
      setPendingUpload(null);
      syncedSnapshotRef.current = {
        userId: profile.userId,
        name: profile.name,
        avatarType: profile.avatarType,
        avatarPreset: profile.avatarPreset,
        avatarPath: profile.avatarPath,
      };
    }
  }, [avatarPreset, avatarType, name, pendingUpload, profile]);

  if (!authReady) return null;
  if (isPasswordRecovery) return <Redirect href="/(auth)/reset-password" />;
  if (!user) return <Redirect href="/(auth)/login" />;

  const currentProfileName = profile?.name ?? user.name;
  const currentAvatarType = profile?.avatarType ?? 'initials';
  const currentAvatarPreset = profile?.avatarPreset ?? null;
  const currentAvatarUrl = profile?.avatarUrl ?? null;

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
    setAvatarType('preset');
    setAvatarPreset(presetId);
    setPendingUpload(null);
    setPickerError('');
    setPickerNeedsSettings(false);
    setProfileError('');
    setProfileSuccess('');
  };

  const handleUseInitials = () => {
    triggerSelectionHaptic();
    setAvatarType('initials');
    setAvatarPreset(null);
    setPendingUpload(null);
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
    if (isPickingImage || isSavingProfile) return;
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
      setPendingUpload(prepared.upload);
      setAvatarType('custom');
      setAvatarPreset(null);
    } catch {
      setPickerError('Não foi possível carregar a imagem selecionada. Tente outra foto.');
    } finally {
      setIsPickingImage(false);
    }
  };

  const handleSaveProfile = async () => {
    if (isSavingProfile || !hasProfileChanges) return;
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
      await updateProfile({
        name: trimmedName,
        avatarType,
        avatarPreset: avatarType === 'preset' ? avatarPreset : null,
        pendingUpload: avatarType === 'custom' ? pendingUpload : null,
      });
      setPendingUpload(null);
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

          <FadeInBlock delay={35}>
            <ProfileDetailsForm
              name={name}
              email={user.email}
              nameError={nameError}
              profileError={profileError}
              profileSuccess={profileSuccess}
              hasProfileChanges={hasProfileChanges}
              isSavingProfile={isSavingProfile}
              isConnected={isConnected}
              topSlot={
                <View style={styles.avatarHeaderSection}>
                  <UserAvatar
                    size={88}
                    name={name || currentProfileName}
                    avatarType={avatarType}
                    avatarPreset={avatarPreset}
                    avatarUrl={previewAvatarUrl}
                    borderWidth={3}
                    borderColor={activePreset?.accentColor ?? colors.avatarBorder}
                  />
                  <Pressable
                    onPress={() => {
                      triggerSelectionHaptic();
                      setAvatarPickerOpen((prev) => !prev);
                    }}
                    style={({ pressed }) => [styles.avatarToggleBtn, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityState={{ expanded: avatarPickerOpen }}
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
                  <CollapsibleSection expanded={avatarPickerOpen}>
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
                setName(value);
                setNameError('');
                setProfileError('');
                setProfileSuccess('');
              }}
              onSaveProfile={() => {
                void handleSaveProfile();
              }}
            />
          </FadeInBlock>

          <FadeInBlock delay={55}>
            <ContentRatingSection isConnected={isConnected} />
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
