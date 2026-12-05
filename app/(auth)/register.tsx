import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Redirect, router } from 'expo-router';
import { useRef, useState } from 'react';
import { Animated, KeyboardAvoidingView, Platform, Pressable, ScrollView, TextInput, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppButton } from '@/components/atoms/AppButton';
import { AppInput } from '@/components/atoms/AppInput';
import { AppText } from '@/components/atoms/AppText';
import { PasswordInput } from '@/components/atoms/PasswordInput';
import { AuthBrandHeader } from '@/components/organisms/AuthBrandHeader';
import { AuthStatusBanners, StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { Theme } from '@/constants/theme';
import { useAuth } from '@/contexts/AuthContext';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { resendSignupConfirmation } from '@/services/authService';
import {
  getPasswordValidationError,
  isValidEmail,
  MAX_NAME_LENGTH,
  PASSWORD_RULES_SUMMARY,
} from '@/types/auth';
import { formatBirthDateInput, parseBirthDateInput } from '@/utils/contentRating';

export default function RegisterScreen() {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);
  const reducedMotion = useReducedMotion();
  const {
    user,
    authReady,
    isPasswordRecovery,
    needsPostSignupOnboarding,
    signUp,
    status,
    errorMessage,
    isConnected,
    clearAuthError,
  } = useAuth();
  const [pendingEmail, setPendingEmail] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendFeedback, setResendFeedback] = useState<{
    tone: 'success' | 'error';
    message: string;
  } | null>(null);
  const [name, setName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [birthDateError, setBirthDateError] = useState('');
  const birthDateInputRef = useRef<TextInput>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [nameError, setNameError] = useState('');
  const [emailError, setEmailError] = useState('');
  const [passwordError, setPasswordError] = useState('');
  const [confirmPasswordError, setConfirmPasswordError] = useState('');
  const [backPressAnim] = useState(() => new Animated.Value(0));
  const nameInputRef = useRef<TextInput>(null);
  const emailInputRef = useRef<TextInput>(null);
  const passwordInputRef = useRef<TextInput>(null);
  const confirmPasswordInputRef = useRef<TextInput>(null);
  const isLoading = status === 'loading';

  const animateBack = (toValue: number) => {
    if (reducedMotion) return;
    Animated.spring(backPressAnim, {
      toValue,
      useNativeDriver: Platform.OS !== 'web',
      speed: 36,
      bounciness: 6,
    }).start();
  };

  if (!authReady) return null;
  if (isPasswordRecovery) {
    return <Redirect href="/(auth)/reset-password" />;
  }
  if (user) {
    return <Redirect href={needsPostSignupOnboarding ? '/onboarding' : '/(tabs)'} />;
  }

  const handleRegister = async () => {
    if (isLoading) return;
    clearAuthError();
    const normalizedName = name.trim().slice(0, MAX_NAME_LENGTH);
    const normalizedEmail = email.trim();
    const validName = normalizedName.length >= 2;
    const parsedBirthDate = parseBirthDateInput(birthDate);
    const validEmail = isValidEmail(normalizedEmail);
    const passwordValidationError = getPasswordValidationError(password);
    const validPassword = passwordValidationError === null;
    const passwordsMatch = password === confirmPassword;

    setNameError(validName ? '' : 'Informe seu nome (pelo menos 2 caracteres).');
    setBirthDateError(parsedBirthDate ? '' : 'Informe uma data de nascimento válida (DD/MM/AAAA).');
    setEmailError(validEmail ? '' : 'Informe um e-mail válido.');
    setPasswordError(passwordValidationError ?? '');
    setConfirmPasswordError(passwordsMatch ? '' : 'As senhas não coincidem.');
    if (!validName) {
      nameInputRef.current?.focus();
      return;
    }
    if (!parsedBirthDate) {
      birthDateInputRef.current?.focus();
      return;
    }
    if (!validEmail) {
      emailInputRef.current?.focus();
      return;
    }
    if (!validPassword) {
      passwordInputRef.current?.focus();
      return;
    }
    if (!passwordsMatch) {
      confirmPasswordInputRef.current?.focus();
      return;
    }

    const result = await signUp(normalizedName, normalizedEmail, password, parsedBirthDate);
    if (result === 'confirmation-pending') {
      setPendingEmail(normalizedEmail);
      setPassword('');
      setConfirmPassword('');
    }
  };

  const handleResend = async () => {
    if (!pendingEmail || resending) return;
    setResending(true);
    setResendFeedback(null);
    try {
      await resendSignupConfirmation(pendingEmail);
      setResendFeedback({
        tone: 'success',
        message: 'Se houver uma confirmação pendente, você receberá um novo link.',
      });
    } catch (error) {
      setResendFeedback({
        tone: 'error',
        message: error instanceof Error ? error.message : 'Não foi possível solicitar o reenvio.',
      });
    } finally {
      setResending(false);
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
            <Pressable
              onPress={() => { clearAuthError(); router.replace('/(auth)/login'); }}
              onPressIn={() => animateBack(1)}
              onPressOut={() => animateBack(0)}
              disabled={isLoading}
              hitSlop={8}
              accessibilityRole="button"
              style={({ pressed }) => [styles.backLink, pressed && styles.pressed]}>
              <Animated.View
                style={{
                  transform: [
                    {
                      translateX: backPressAnim.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0, -3.5],
                      }),
                    },
                  ],
                }}>
                <MaterialIcons name="arrow-back" size={18} color={colors.accentLink} />
              </Animated.View>
              <AppText tipo="legenda" peso="forte" style={styles.link}>Voltar para o login</AppText>
            </Pressable>

            <AuthBrandHeader />

            {pendingEmail ? (
              <View style={styles.card}>
                <AppText headingLevel={1} tipo="titulo" peso="forte" style={styles.title}>Verifique seu e-mail</AppText>
                <AppText tipo="texto" style={styles.subtitle} accessibilityLiveRegion="polite">
                  Confira a caixa de entrada e o spam de {pendingEmail}. Se receber um link de confirmação,
                  abra-o e depois faça login. Se seu e-mail já estiver confirmado, você pode entrar agora.
                </AppText>
                {resendFeedback && (
                  <StatusFeedbackBanner
                    tone={resendFeedback.tone}
                    message={resendFeedback.message}
                    style={styles.feedbackSpacing}
                  />
                )}
                <AppButton
                  titulo={resending ? 'Solicitando reenvio…' : 'Reenviar e-mail de confirmação'}
                  onPress={() => { void handleResend(); }}
                  disabled={resending}
                  estilo={styles.submitButton}
                />
                <Pressable
                  onPress={() => { clearAuthError(); router.replace('/(auth)/login'); }}
                  style={({ pressed }) => [styles.confirmLoginButton, pressed && styles.pressed]}
                  accessibilityRole="button">
                  <AppText tipo="legenda" peso="forte" style={styles.link}>Ir para o login</AppText>
                </Pressable>
              </View>
            ) : (
              <View style={styles.card}>
                <AppText headingLevel={1} tipo="titulo" peso="forte" style={styles.titleCard}>Criar conta</AppText>

                <AuthStatusBanners
                  isConnected={isConnected}
                  offlineMessage="Sem conexão com a internet. Conecte-se para sincronizar sua nova conta."
                  status={status}
                  errorMessage={errorMessage}
                  errorTitle="Não foi possível criar a conta"
                  onRetry={() => { void handleRegister(); }}
                />

                <AppInput
                  ref={nameInputRef}
                  rotulo="Nome"
                  placeholder="Como podemos chamar você?"
                  value={name}
                  onChangeText={(value) => { setName(value); setNameError(''); clearAuthError(); }}
                  autoCapitalize="words"
                  autoComplete="name"
                  textContentType="name"
                  returnKeyType="next"
                  onSubmitEditing={() => birthDateInputRef.current?.focus()}
                  editable={!isLoading}
                  erro={nameError}
                />
                <AppInput
                  ref={birthDateInputRef}
                  rotulo="Data de nascimento"
                  placeholder="DD/MM/AAAA"
                  value={birthDate}
                  onChangeText={(value) => {
                    setBirthDate(formatBirthDateInput(value));
                    setBirthDateError('');
                    clearAuthError();
                  }}
                  keyboardType="number-pad"
                  autoComplete="birthdate-full"
                  maxLength={10}
                  returnKeyType="next"
                  onSubmitEditing={() => emailInputRef.current?.focus()}
                  editable={!isLoading}
                  erro={birthDateError}
                />
                <AppInput
                  ref={emailInputRef}
                  rotulo="E-mail"
                  placeholder="seu@email.com"
                  value={email}
                  onChangeText={(value) => { setEmail(value); setEmailError(''); clearAuthError(); }}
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
                  placeholder="Crie uma senha"
                  helperText={PASSWORD_RULES_SUMMARY}
                  value={password}
                  onChangeText={(value) => { setPassword(value); setPasswordError(''); clearAuthError(); }}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="next"
                  onSubmitEditing={() => confirmPasswordInputRef.current?.focus()}
                  editable={!isLoading}
                  erro={passwordError}
                />
                <PasswordInput
                  ref={confirmPasswordInputRef}
                  rotulo="Confirmar senha"
                  placeholder="Repita sua senha"
                  value={confirmPassword}
                  onChangeText={(value) => { setConfirmPassword(value); setConfirmPasswordError(''); clearAuthError(); }}
                  autoComplete="new-password"
                  textContentType="newPassword"
                  returnKeyType="done"
                  editable={!isLoading}
                  onSubmitEditing={() => { void handleRegister(); }}
                  erro={confirmPasswordError}
                />

                <AppButton
                  titulo={isLoading ? 'Criando conta…' : 'Criar conta'}
                  onPress={() => { void handleRegister(); }}
                  disabled={isLoading}
                  estilo={styles.submitButton}
                />
              </View>
            )}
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
  container: { width: '100%' as const, maxWidth: 460, alignSelf: 'center' as const, paddingHorizontal: 20, paddingVertical: 16 },
  pressed: { opacity: 0.84 },
  backLink: { alignSelf: 'flex-start' as const, minHeight: theme.touchTarget.min, flexDirection: 'row' as const, alignItems: 'center' as const, gap: 6, paddingRight: 6, marginBottom: 4 },
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 20,
  },
  title: { color: theme.colors.textPrimary, fontSize: 25, lineHeight: 30, letterSpacing: -0.45, marginBottom: 5 },
  titleCard: { color: theme.colors.textPrimary, fontSize: 25, lineHeight: 30, letterSpacing: -0.45, marginBottom: 16 },
  subtitle: { color: theme.colors.textSecondary, fontSize: 14.5, lineHeight: 21, marginBottom: 14 },
  feedbackSpacing: { marginBottom: 14 },
  submitButton: { borderRadius: 14, marginTop: 4 },
  confirmLoginButton: { alignSelf: 'center' as const, minHeight: theme.touchTarget.min, justifyContent: 'center' as const, paddingHorizontal: 8, marginTop: 6 },
  link: { color: theme.colors.accentLink, fontSize: 14 },
});
