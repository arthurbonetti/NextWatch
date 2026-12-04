import MaterialIcons from '@expo/vector-icons/MaterialIcons';
import { Pressable, View } from 'react-native';

import { AppButton } from '@/components/atoms/AppButton';
import { AppText } from '@/components/atoms/AppText';
import { CollapsibleSection } from '@/components/atoms/CollapsibleSection';
import { PasswordInput } from '@/components/atoms/PasswordInput';
import { StatusFeedbackBanner } from '@/components/organisms/AuthStatusBanners';
import { Theme } from '@/constants/theme';
import { useTheme, useThemedStyles } from '@/contexts/ThemeContext';
import { PASSWORD_RULES_SUMMARY } from '@/types/auth';

type PasswordChangeSectionProps = {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
  currentPasswordError: string;
  newPasswordError: string;
  confirmPasswordError: string;
  passwordError: string;
  passwordSuccess: string;
  isSavingPassword: boolean;
  isConnected: boolean | null;
  expanded?: boolean;
  onToggleExpanded?: () => void;
  onChangeCurrentPassword: (value: string) => void;
  onChangeNewPassword: (value: string) => void;
  onChangeConfirmPassword: (value: string) => void;
  onSubmit: () => void;
};

/** Seção de alteração de senha com abertura sob demanda, validação local e feedback de sucesso/erro. */
export function PasswordChangeSection({
  currentPassword,
  newPassword,
  confirmPassword,
  currentPasswordError,
  newPasswordError,
  confirmPasswordError,
  passwordError,
  passwordSuccess,
  isSavingPassword,
  isConnected,
  expanded = true,
  onToggleExpanded,
  onChangeCurrentPassword,
  onChangeNewPassword,
  onChangeConfirmPassword,
  onSubmit,
}: PasswordChangeSectionProps) {
  const { colors } = useTheme();
  const styles = useThemedStyles(createStyles);

  const formContent = (
    <View style={onToggleExpanded ? styles.collapsibleBody : undefined}>
      <AppText tipo="legenda" style={styles.cardSubtitle}>
        Confirme sua senha atual para definir uma nova senha.
      </AppText>

      <PasswordInput
        rotulo="Senha atual"
        placeholder="Digite sua senha atual"
        value={currentPassword}
        onChangeText={onChangeCurrentPassword}
        autoComplete="current-password"
        textContentType="password"
        returnKeyType="next"
        editable={!isSavingPassword}
        erro={currentPasswordError}
      />

      <PasswordInput
        rotulo="Nova senha"
        placeholder="Digite a nova senha"
        helperText={PASSWORD_RULES_SUMMARY}
        value={newPassword}
        onChangeText={onChangeNewPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="next"
        editable={!isSavingPassword}
        erro={newPasswordError}
      />

      <PasswordInput
        rotulo="Confirmar nova senha"
        placeholder="Repita a nova senha"
        value={confirmPassword}
        onChangeText={onChangeConfirmPassword}
        autoComplete="new-password"
        textContentType="newPassword"
        returnKeyType="done"
        editable={!isSavingPassword}
        onSubmitEditing={onSubmit}
        erro={confirmPasswordError}
      />

      {passwordError ? (
        <StatusFeedbackBanner
          tone="error"
          message={passwordError}
          style={styles.feedbackSpacing}
        />
      ) : null}
      {passwordSuccess ? (
        <StatusFeedbackBanner
          tone="success"
          message={passwordSuccess}
          style={styles.feedbackSpacing}
        />
      ) : null}

      <AppButton
        titulo={isSavingPassword ? 'Atualizando senha…' : 'Atualizar senha'}
        onPress={onSubmit}
        disabled={
          isSavingPassword ||
          isConnected === false ||
          (!currentPassword && !newPassword && !confirmPassword)
        }
        estilo={styles.primaryBtn}
      />
    </View>
  );

  return (
    <View style={styles.card}>
      {onToggleExpanded ? (
        <>
          <Pressable
            onPress={onToggleExpanded}
            style={({ pressed }) => [styles.toggleHeader, pressed && styles.pressed]}
            accessibilityRole="button"
            accessibilityState={{ expanded }}
            accessibilityLabel={expanded ? 'Ocultar alteração de senha' : 'Alterar senha'}>
            <View style={styles.toggleIconBox}>
              <MaterialIcons name="lock-outline" size={20} color={colors.accentLink} />
            </View>
            <View style={styles.toggleCopy}>
              <AppText tipo="subtitulo" peso="forte" style={styles.cardTitle}>
                Alterar senha
              </AppText>
              <AppText tipo="legenda" style={styles.toggleHint}>
                {expanded ? 'Preencha os campos para atualizar' : 'Atualizar senha da conta'}
              </AppText>
            </View>
            <MaterialIcons
              name={expanded ? 'expand-less' : 'expand-more'}
              size={22}
              color={colors.textMuted}
            />
          </Pressable>
          <CollapsibleSection expanded={expanded}>
            {formContent}
          </CollapsibleSection>
        </>
      ) : (
        <>
          <AppText tipo="subtitulo" peso="forte" style={styles.cardTitle}>
            Alterar senha
          </AppText>
          {formContent}
        </>
      )}
    </View>
  );
}

const createStyles = (theme: Theme) => ({
  pressed: { opacity: 0.85 },
  card: {
    backgroundColor: theme.colors.bgSurface,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: theme.colors.borderSubtle,
    padding: 20,
  },
  toggleHeader: {
    flexDirection: 'row' as const,
    alignItems: 'center' as const,
    gap: 12,
  },
  toggleIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: theme.colors.bgSurfaceAlt,
    alignItems: 'center' as const,
    justifyContent: 'center' as const,
  },
  toggleCopy: {
    flex: 1,
    gap: 2,
  },
  toggleHint: {
    color: theme.colors.textSecondary,
    fontSize: 12.5,
  },
  collapsibleBody: {
    paddingTop: 16,
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: theme.colors.borderSubtle,
  },
  cardTitle: {
    color: theme.colors.textPrimary,
    fontSize: 18,
    lineHeight: 23,
  },
  cardSubtitle: {
    color: theme.colors.textSecondary,
    fontSize: 13,
    lineHeight: 19,
    marginBottom: 16,
  },
  feedbackSpacing: {
    marginBottom: 14,
  },
  primaryBtn: {
    borderRadius: 14,
    marginTop: 2,
  },
});
