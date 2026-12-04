import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { useRef, useState } from 'react';
import { Keyboard, KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AnimatedModalShell } from '@/components/organisms/AnimatedModalShell';
import { AppButton } from '@/components/atoms/AppButton';
import { AppIcon } from '@/components/atoms/AppIcon';
import { AppInput } from '@/components/atoms/AppInput';
import { AppText } from '@/components/atoms/AppText';
import { PasswordInput } from '@/components/atoms/PasswordInput';
import { AuthBrandHeader } from '@/components/organisms/AuthBrandHeader';
import { AuthStatusBanners, StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { hasSupabaseConfig } from '@/services/supabase';
import { isValidEmail, MAX_PASSWORD_LENGTH, MIN_LOGIN_PASSWORD_LENGTH } from '@/types/auth';
import { isPasswordRecoveryUrl } from '@/utils/recoveryUrl';

const RECOVERY_TITLE = 'Redefinir senha';

export default function LoginScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const {
    user,
    authReady,
    isPasswordRecovery,
    needsPostSignupOnboarding,
    signIn,
    sendPasswordReset,
    status,
    errorMessage,
    isConnected,
    clearAuthError,
  } = useAuth();
  const { passwordReset, logout } = useLocalSearchParams<{ passwordReset?: string; logout?: string }>();
  const [dismissedResetBanner, setDismissedResetBanner] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');

  const forgotPasswordRef = useRef<View>(null);
  const recoveryTitleRef = useRef<Text>(null);
  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const recoveryEmailInputRef = useRef<TextInput>(null);
  const [recoveryVisible, setRecoveryVisible] = useState(false);
  const [recoveryEmail, setRecoveryEmail] = useState('');
  const [recoveryEmailError, setRecoveryEmailError] = useState('');
  const [recoveryFeedback, setRecoveryFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const [recoverySending, setRecoverySending] = useState(false);
  const recoverySendingRef = useRef(false);

  const recoveryEnabled = process.env.EXPO_PUBLIC_PASSWORD_RECOVERY_ENABLED === 'true' && hasSupabaseConfig();

  const isLoading = status === 'loading';
  const showPasswordResetSuccess = passwordReset === '1' && !dismissedResetBanner;
  const webRecoveryPending =
    Platform.OS === 'web' &&
    typeof window !== 'undefined' &&
    isPasswordRecoveryUrl(window.location.href);

  if (webRecoveryPending) {
    return null;
  }
  if (authReady && isPasswordRecovery) {
    return <Redirect href="/(auth)/reset-password" />;
  }
  if (authReady && user) {
    return <Redirect href={needsPostSignupOnboarding ? '/onboarding' : '/(tabs)'} />;
  }

  const handleLogin = async () => {
    if (isLoading) return;
    clearAuthError();
    const normalizedEmail = email.trim();
    const validEmail = isValidEmail(normalizedEmail);
    const validPassword =
      password.length >= MIN_LOGIN_PASSWORD_LENGTH && password.length <= MAX_PASSWORD_LENGTH;
    setEmailError(validEmail ? '' : 'Informe um e-mail válido.');
    setPasswordError(
      password.length === 0
        ? 'Informe sua senha.'
        : validPassword
          ? ''
          : 'E-mail ou senha inválidos.',
    );
    if (!validEmail) {
      emailInputRef.current?.focus();
      return;
    }
    if (!validPassword) {
      passwordInputRef.current?.focus();
      return;
    }

    const ok = await signIn(normalizedEmail, password);
    if (ok) {
      router.replace('/(tabs)');
    }
  };

  const openRecoverySheet = () => {
    Keyboard.dismiss();
    setRecoveryEmail(email.trim());
    setRecoveryEmailError('');
    setRecoveryFeedback(null);
    setRecoveryVisible(true);
  };

  const handleSendPasswordReset = async () => {
    if (recoverySendingRef.current) return;
    setRecoveryFeedback(null);
    const normalizedEmail = recoveryEmail.trim();
    if (!isValidEmail(normalizedEmail)) {
      setRecoveryEmailError('Informe um e-mail válido.');
      recoveryEmailInputRef.current?.focus();
      return;
    }
    setRecoveryEmailError('');
    if (!recoveryEnabled) {
      setRecoveryFeedback({ tone: 'success', message: 'Simulação concluída.' });
      return;
    }

    recoverySendingRef.current = true;
    setRecoverySending(true);
    try {
      await sendPasswordReset(normalizedEmail);
      setRecoveryFeedback({
        tone: 'success',
        message: 'Se houver uma conta com esse e-mail, você receberá um código. Confira a caixa de entrada e o spam.',
      });
    } catch (error) {
      setRecoveryFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Não foi possível solicitar o código. Tente novamente.',
      });
    } finally {
      recoverySendingRef.current = false;
      setRecoverySending(false);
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
              <AppText headingLevel={1} tipo="titulo" peso="forte" style={styles.title}>Entrar</AppText>

              {showPasswordResetSuccess ? (
                <StatusFeedbackBanner
                  tone="success"
                  message="Senha redefinida com sucesso! Entre com sua nova senha."
                  style={styles.bannerSpacing}
                />
              ) : null}

              {logout === 'local' && (
                <StatusFeedbackBanner
                  tone="warning"
                  message="Você saiu deste aparelho. A revogação das sessões nos outros aparelhos ficou sem confirmação."
                  style={styles.bannerSpacing}
                />
              )}
              <AuthStatusBanners
                isConnected={isConnected}
                offlineMessage="Sem conexão com a internet. Você ainda pode acessar sua sessão salva neste aparelho."
                status={status}
                errorMessage={errorMessage}
                errorTitle="Não foi possível entrar"
                onRetry={() => { void handleLogin(); }}
              />

              <AppInput
                ref={emailInputRef}
                rotulo="E-mail"
                placeholder="seu@email.com"
                value={email}
                onChangeText={(value) => { setEmail(value); setEmailError(''); setDismissedResetBanner(true); clearAuthError(); }}
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                textContentType="emailAddress"
                returnKeyType="next"
                onSubmitEditing={() => passwordInputRef.current?.focus()}
                editable={!isLoading}
                erro={emailError}
              />
              <PasswordInput
                ref={passwordInputRef}
                rotulo="Senha"
                placeholder="Digite sua senha"
                labelAccessory={
                  <Pressable
                    ref={forgotPasswordRef}
                    onPress={openRecoverySheet}
                    disabled={isLoading || recoverySending}
                    hitSlop={8}
                    style={({ pressed }) => [styles.forgotButton, pressed && styles.pressed]}
                    accessibilityRole="button"
                    accessibilityLabel="Esqueci minha senha">
                    <AppText tipo="legenda" peso="forte" style={styles.forgotLink}>
                      Esqueci minha senha
                    </AppText>
                  </Pressable>
                }
                value={password}
                onChangeText={(value) => { setPassword(value); setPasswordError(''); clearAuthError(); }}
                autoComplete="current-password"
                textContentType="password"
                returnKeyType="done"
                editable={!isLoading}
                onSubmitEditing={() => { void handleLogin(); }}
                erro={passwordError}
              />

              <AppButton
                titulo={isLoading ? 'Entrando…' : 'Entrar'}
                onPress={() => { void handleLogin(); }}
                disabled={isLoading}
                estilo={styles.submitButton}
              />
            </View>

            <View style={styles.accountPrompt}>
              <AppText tipo="legenda" style={styles.accountText}>Ainda não tem conta?</AppText>
              <Pressable
                onPress={() => { clearAuthError(); router.push('/(auth)/register'); }}
                disabled={isLoading}
                hitSlop={8}
                style={({ pressed }) => [styles.linkButton, pressed && styles.pressed]}
                accessibilityRole="button">
                <AppText tipo="legenda" peso="forte" style={styles.link}>Criar conta</AppText>
              </Pressable>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <AnimatedModalShell
        visible={recoveryVisible}
        onClose={() => setRecoveryVisible(false)}
        variant="sheet"
        dialogLabel={RECOVERY_TITLE}
        initialFocusRef={recoveryTitleRef}
        returnFocusRef={forgotPasswordRef}
        keyboardAvoiding
        scrollable
        backdropAccessibilityLabel="Fechar recuperação de senha">
        <View style={styles.sheetHeaderRow}>
          <AppText
            ref={recoveryTitleRef}
            headingLevel={2}
            tabIndex={Platform.OS === 'web' ? -1 : undefined}
            tipo="subtitulo"
            familia="editorial"
            peso="forte"
            style={styles.sheetTitle}>
            {RECOVERY_TITLE}
          </AppText>
          <Pressable
            onPress={() => setRecoveryVisible(false)}
            hitSlop={6}
            style={({ pressed }) => [styles.sheetCloseBtn, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityLabel="Fechar recuperação de senha">
            <AppIcon name="close" size={18} color={colors.textSecondary} />
          </Pressable>
        </View>
        <AppText tipo="legenda" style={styles.sheetSubtitle}>
          {recoveryEnabled
            ? 'Informe o e-mail da sua conta para receber um código de recuperação.'
            : 'Recuperação por e-mail indisponível neste ambiente.'}
        </AppText>

        <AppInput
          ref={recoveryEmailInputRef}
          rotulo="E-mail da conta"
          placeholder="seu@email.com"
          value={recoveryEmail}
          onChangeText={(value) => {
            setRecoveryEmail(value);
            setRecoveryEmailError('');
            setRecoveryFeedback(null);
          }}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="emailAddress"
          returnKeyType="done"
          onSubmitEditing={() => { void handleSendPasswordReset(); }}
          editable={!recoverySending}
          erro={recoveryEmailError}
        />

        {recoveryFeedback && (
          <StatusFeedbackBanner
            tone={recoveryFeedback.tone}
            message={recoveryFeedback.message}
            style={styles.bannerSpacing}
          />
        )}

        <AppButton
          titulo={recoveryEnabled
            ? (recoverySending ? 'Solicitando código…' : 'Solicitar código')
            : 'Simular recuperação'}
          onPress={() => { void handleSendPasswordReset(); }}
          disabled={recoverySending}
          estilo={styles.submitButton}
        />
        {recoveryEnabled && (
          <Pressable
            onPress={() => {
              setRecoveryVisible(false);
              router.push('/(auth)/reset-password');
            }}
            style={({ pressed }) => [styles.codeLinkButton, pressed && styles.pressed]}
            accessibilityRole="button">
            <AppText tipo="legenda" peso="forte" style={styles.link}>Já tenho um código</AppText>
          </Pressable>
        )}
      </AnimatedModalShell>
    </SafeAreaView>
  );
}

const createStyles = (theme: Theme) => ({
  safeArea: {
    flex: 1,
    backgroundColor: theme.colors.bgPrimary,
  },
  keyboardView: { flex: 1 },
  scrollContent: { flexGrow: 1, justifyContent: 'center' as const },
  container: {
    width: '100%' as const,
    maxWidth: 460,
    alignSelf: 'center' as const,
    paddingHorizontal: 20,
    paddingVertical: 18,
  },
  pressed: { opacity: 0.84 },
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 20,
  },
  title: { color: theme.colors.textPrimary, fontSize: 25, lineHeight: 30, letterSpacing: -0.45, marginBottom: 16 },
  bannerSpacing: { marginBottom: 14 },
  forgotButton: {
    minHeight: theme.touchTarget.min,
    justifyContent: 'center' as const,
    marginVertical: -13,
    paddingHorizontal: 4,
  },
  forgotLink: {
    color: theme.colors.accentLink,
    fontSize: 12.5,
  },
  submitButton: { borderRadius: 14, marginTop: 4 },
  accountPrompt: { flexDirection: 'row' as const, justifyContent: 'center' as const, alignItems: 'center' as const, gap: 4, marginTop: 12 },
  accountText: { color: theme.colors.textSecondary, fontSize: 13 },
  linkButton: { minHeight: theme.touchTarget.min, justifyContent: 'center' as const, paddingHorizontal: 4 },
  codeLinkButton: { alignSelf: 'center' as const, minHeight: theme.touchTarget.min, justifyContent: 'center' as const, paddingHorizontal: 8, marginTop: 4 },
  link: { color: theme.colors.accentLink, fontSize: 14 },
  sheetHeaderRow: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    justifyContent: 'space-between' as const,
    gap: 12,
    marginBottom: 6,
  },
  sheetTitle: {
    flex: 1,
    color: theme.colors.textPrimary,
    fontSize: 22,
    lineHeight: 27,
    letterSpacing: -0.35,
  },
  sheetCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
    backgroundColor: theme.colors.bgSurfaceAlt,
  },
  sheetSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 16,
  },
});
