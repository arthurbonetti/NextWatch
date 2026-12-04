import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { router } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppInput } from '@/components/atoms/AppInput';
import { AppText } from '@/components/atoms/AppText';
import { PasswordInput } from '@/components/atoms/PasswordInput';
import { AuthBrandHeader } from '@/components/organisms/AuthBrandHeader';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { usePasswordRecovery } from '@/hooks/usePasswordRecovery';
import { getPasswordValidationError, PASSWORD_RULES_SUMMARY } from '@/types/auth';

export default function ResetPasswordScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const { cancelPasswordRecovery, completePasswordRecovery } = useAuth();
  const {
    recoveryHandle,
    checkingLink,
    linkErrorMessage,
    clearRecoveryState,
    verifyCode,
  } = usePasswordRecovery();

  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPasswordError, setNewPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [submitError, setSubmitError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const newPasswordInputRef = useRef<TextInput>(null);
  const confirmPasswordInputRef = useRef<TextInput>(null);

  const handleBackToLogin = useCallback(async () => {
    clearRecoveryState();
    await cancelPasswordRecovery();
    router.replace('/(auth)/login');
  }, [cancelPasswordRecovery, clearRecoveryState]);

  const handleReset = async () => {
    if (isSubmitting || !recoveryHandle) return;
    setSubmitError('');

    const passwordValidationError = getPasswordValidationError(newPassword);
    const validNew = passwordValidationError === null;
    const passwordsMatch = newPassword === confirmPassword;

    setNewPasswordError(passwordValidationError ?? '');
    setConfirmPasswordError(passwordsMatch ? '' : 'As senhas não coincidem.');
    if (!validNew) {
      newPasswordInputRef.current?.focus();
      return;
    }
    if (!passwordsMatch) {
      confirmPasswordInputRef.current?.focus();
      return;
    }

    setIsSubmitting(true);
    try {
      await completePasswordRecovery(newPassword, recoveryHandle);
      clearRecoveryState();
      router.replace({ pathname: '/(auth)/login', params: { passwordReset: '1' } });
    } catch (error) {
      setSubmitError(
        error instanceof Error
          ? error.message
          : 'Não foi possível redefinir sua senha. Solicite um novo link no login.',
      );
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView
        style={styles.keyboardView}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          keyboardShouldPersistTaps="handled"
          automaticallyAdjustKeyboardInsets
          showsVerticalScrollIndicator={false}>
          <View style={styles.container}>
            <AuthBrandHeader />

            <View style={styles.card}>
              <AppText headingLevel={1} tipo="titulo" peso="forte" style={styles.title}>
                Nova senha
              </AppText>
              {recoveryHandle ? (
                <AppText tipo="texto" style={styles.subtitle}>
                  Defina uma nova senha para sua conta.
                </AppText>
              ) : null}

              {checkingLink ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator size="small" color={colors.accentLink} />
                  <AppText tipo="legenda" style={styles.loadingText}>
                    Validando recuperação…
                  </AppText>
                </View>
              ) : !recoveryHandle ? (
                <View style={styles.expiredBox}>
                  <AppText tipo="legenda" style={styles.expiredText}>
                    {submitError || linkErrorMessage || 'Digite o código enviado para o e-mail da sua conta.'}
                  </AppText>
                  <AppInput rotulo="E-mail da conta" value={email} onChangeText={setEmail}
                    keyboardType="email-address" autoCapitalize="none" autoComplete="email" />
                  <AppInput rotulo="Código de recuperação" value={otp} onChangeText={setOtp}
                    keyboardType="number-pad" autoComplete="one-time-code" maxLength={10} />
                  <AppButton titulo="Verificar código" onPress={() => verifyCode({ email, otp: otp.trim() })}
                    disabled={!email.trim() || !otp.trim()} estilo={styles.submitButton} />
                </View>
              ) : (
                <>
                  <PasswordInput
                    ref={newPasswordInputRef}
                    rotulo="Nova senha"
                    placeholder="Digite a nova senha"
                    helperText={PASSWORD_RULES_SUMMARY}
                    value={newPassword}
                    onChangeText={(value) => {
                      setNewPassword(value);
                      setNewPasswordError('');
                      setSubmitError('');
                    }}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="next"
                    onSubmitEditing={() => confirmPasswordInputRef.current?.focus()}
                    editable={!isSubmitting}
                    erro={newPasswordError}
                  />

                  <PasswordInput
                    ref={confirmPasswordInputRef}
                    rotulo="Confirmar nova senha"
                    placeholder="Repita a nova senha"
                    value={confirmPassword}
                    onChangeText={(value) => {
                      setConfirmPassword(value);
                      setConfirmPasswordError('');
                      setSubmitError('');
                    }}
                    autoComplete="new-password"
                    textContentType="newPassword"
                    returnKeyType="done"
                    editable={!isSubmitting}
                    onSubmitEditing={() => {
                      void handleReset();
                    }}
                    erro={confirmPasswordError}
                  />

                  {submitError ? (
                    <View
                      style={[styles.feedbackBanner, styles.errorBanner]}
                      accessibilityRole="alert"
                      accessibilityLiveRegion="assertive">
                      <MaterialIcons
                        name="error-outline"
                        size={18}
                        color={colors.dangerText}
                        accessible={false}
                        importantForAccessibility="no"
                      />
                      <AppText tipo="legenda" peso="semiforte" style={[styles.feedbackText, styles.errorText]}>
                        {submitError}
                      </AppText>
                    </View>
                  ) : null}

                  <AppButton
                    titulo={isSubmitting ? 'Salvando senha…' : 'Salvar nova senha'}
                    onPress={() => {
                      void handleReset();
                    }}
                    disabled={isSubmitting}
                    estilo={styles.submitButton}
                  />
                </>
              )}
            </View>

            <View style={styles.footerPrompt}>
              <Pressable
                onPress={() => {
                  void handleBackToLogin();
                }}
                hitSlop={8}
                style={({ pressed }) => [styles.footerLinkBtn, pressed && styles.pressed]}
                accessibilityRole="button">
                <AppText tipo="legenda" peso="forte" style={styles.link}>
                  Voltar para o login
                </AppText>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: { flex: 1, backgroundColor: theme.colors.bgPrimary },
  keyboardView: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' as const },
  container: {
    width: '100%' as const,
    maxWidth: 460,
    alignSelf: 'center' as const,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 20,
  },
  title: {
    color: theme.colors.textPrimary,
    fontSize: 25,
    lineHeight: 30,
    letterSpacing: -0.45,
    marginBottom: 5,
  },
  subtitle: {
    color: theme.colors.textSecondary,
    fontSize: 14.5,
    lineHeight: 21,
    marginBottom: 16,
  },
  loadingRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    gap: 8,
    paddingVertical: 18,
  },
  loadingText: { color: theme.colors.textSecondary, fontSize: 13 },
  expiredBox: {
    gap: 12,
    paddingVertical: 10,
  },
  expiredText: {
    color: theme.colors.textSecondary,
    textAlign: 'center' as const,
    lineHeight: 19,
  },
  submitButton: { borderRadius: 14, marginTop: 4, width: '100%' as const },
  feedbackBanner: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    marginBottom: 14,
  },
  errorBanner: {
    backgroundColor: theme.colors.dangerIconBg,
    borderColor: theme.colors.dangerBorder,
  },
  successBanner: {
    backgroundColor: theme.colors.bgSuccess,
    borderColor: theme.colors.borderSuccess,
  },
  feedbackText: { flex: 1, fontSize: 13, lineHeight: 18 },
  errorText: { color: theme.colors.dangerText },
  pressed: { opacity: 0.84 },
  footerPrompt: { alignItems: 'center' as const, marginTop: 12 },
  footerLinkBtn: { minHeight: theme.touchTarget.min, justifyContent: 'center' as const, paddingHorizontal: 8 },
  link: { color: theme.colors.accentLink, fontSize: 14 },
});
