import { Ionicons } from '@expo/vector-icons';
import * as Google from 'expo-auth-session/providers/google';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenContainer } from '../../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../../src/components/ui/SurfaceCard';
import {
  googleAuthRequest,
  loginRequest,
  registerRequest,
} from '../../src/services/finance-api';
import { useAppStore } from '../../src/store/app.store';
import { radii, spacing, useAppTheme } from '../../src/theme/theme';
import type { Currency } from '../../src/utils/formatters';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_WEB_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID?.trim() || undefined;
const GOOGLE_ANDROID_CLIENT_ID =
  process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID?.trim() || undefined;
const GOOGLE_IOS_CLIENT_ID = process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.trim() || undefined;

function hasPlatformGoogleClientId(): boolean {
  if (Platform.OS === 'android') {
    return Boolean(GOOGLE_ANDROID_CLIENT_ID || GOOGLE_WEB_CLIENT_ID);
  }
  if (Platform.OS === 'ios') {
    return Boolean(GOOGLE_IOS_CLIENT_ID || GOOGLE_WEB_CLIENT_ID);
  }
  return Boolean(GOOGLE_WEB_CLIENT_ID);
}

interface GoogleButtonProps {
  mode: 'login' | 'register';
  preferredCurrency: Currency;
  disabled: boolean;
  onStart: () => void;
  onSuccess: () => void;
  onError: (message: string) => void;
  onFinish: () => void;
}

function ConfiguredGoogleButton({
  mode,
  preferredCurrency,
  disabled,
  onStart,
  onSuccess,
  onError,
  onFinish,
}: GoogleButtonProps) {
  const { colors } = useAppTheme();
  const setSession = useAppStore((s) => s.setSession);

  const [request, response, promptAsync] = Google.useAuthRequest({
    ...(GOOGLE_WEB_CLIENT_ID ? { webClientId: GOOGLE_WEB_CLIENT_ID } : {}),
    ...(GOOGLE_ANDROID_CLIENT_ID
      ? { androidClientId: GOOGLE_ANDROID_CLIENT_ID }
      : GOOGLE_WEB_CLIENT_ID
        ? { androidClientId: GOOGLE_WEB_CLIENT_ID }
        : {}),
    ...(GOOGLE_IOS_CLIENT_ID
      ? { iosClientId: GOOGLE_IOS_CLIENT_ID }
      : GOOGLE_WEB_CLIENT_ID
        ? { iosClientId: GOOGLE_WEB_CLIENT_ID }
        : {}),
    scopes: ['openid', 'profile', 'email'],
  });

  useEffect(() => {
    if (!response) return;

    if (response.type === 'error') {
      onError('No se pudo completar la autenticación con Google.');
      onFinish();
      return;
    }

    if (response.type !== 'success') {
      onFinish();
      return;
    }

    const idToken =
      response.authentication?.idToken ??
      (typeof response.params?.id_token === 'string' ? response.params.id_token : undefined);
    const accessToken = response.authentication?.accessToken ?? undefined;

    if (!idToken && !accessToken) {
      onError('Google no devolvió una credencial válida. Intenta de nuevo.');
      onFinish();
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const session = await googleAuthRequest({
          ...(idToken ? { idToken } : {}),
          ...(accessToken ? { accessToken } : {}),
          preferredCurrency,
        });
        if (cancelled) return;

        await setSession({
          user: session.user,
          accessToken: session.tokens.accessToken,
          refreshToken: session.tokens.refreshToken,
        });

        if (Platform.OS !== 'web') {
          void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
        }
        onSuccess();
      } catch (err) {
        if (cancelled) return;
        onError(
          err instanceof Error
            ? err.message
            : 'No se pudo iniciar sesión con Google. Intenta de nuevo.',
        );
      } finally {
        if (!cancelled) onFinish();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [response, preferredCurrency, setSession, onError, onFinish, onSuccess]);

  const handlePress = async () => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    onStart();
    try {
      await promptAsync();
    } catch {
      onError('No se pudo abrir la ventana de acceso de Google.');
      onFinish();
    }
  };

  return (
    <Pressable
      onPress={() => void handlePress()}
      disabled={disabled || !request}
      style={[
        styles.googleBtn,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
          opacity: disabled || !request ? 0.6 : 1,
        },
      ]}
      accessibilityRole="button"
    >
      <Ionicons name="logo-google" size={18} color={colors.textPrimary} />
      <Text style={[styles.googleBtnText, { color: colors.textPrimary }]}>
        {mode === 'register' ? 'Registrarme con Google' : 'Continuar con Google'}
      </Text>
    </Pressable>
  );
}

export default function LoginScreen() {
  const { colors } = useAppTheme();
  const setSession = useAppStore((s) => s.setSession);
  const enableDemoMode = useAppStore((s) => s.enableDemoMode);

  const [mode, setMode] = useState<'login' | 'register'>('login');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [preferredCurrency, setPreferredCurrency] = useState<Currency>('NIO');
  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const googleConfigured = hasPlatformGoogleClientId();

  const handleSubmit = async () => {
    setErrorMessage(null);
    if (!email.trim() || !password) {
      setErrorMessage('Ingresa tu correo y contraseña.');
      return;
    }

    setLoading(true);
    try {
      const response =
        mode === 'login'
          ? await loginRequest({ email: email.trim(), password })
          : await registerRequest({
              email: email.trim(),
              password,
              fullName: fullName.trim() || 'Usuario TrackWise',
              preferredCurrency,
            });

      await setSession({
        user: response.user,
        accessToken: response.tokens.accessToken,
        refreshToken: response.tokens.refreshToken,
      });

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      router.replace('/(tabs)');
    } catch (error) {
      setErrorMessage(
        error instanceof Error
          ? error.message
          : 'No pudimos completar tu solicitud. Intenta nuevamente.',
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} style={styles.closeBtn} accessibilityRole="button">
          <Ionicons name="close" size={24} color={colors.textPrimary} />
        </Pressable>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          {mode === 'login' ? 'Bienvenido de vuelta' : 'Crea tu cuenta'}
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Tus cuentas, tarjetas y metas financieras protegidas en la nube.
        </Text>
      </View>

      <SegmentedControl
        value={mode}
        onChange={(next) => {
          setMode(next);
          setErrorMessage(null);
        }}
        options={[
          { value: 'login', label: 'Iniciar sesión' },
          { value: 'register', label: 'Crear cuenta' },
        ]}
      />

      {/* Google OAuth Button */}
      {googleConfigured ? (
        <ConfiguredGoogleButton
          mode={mode}
          preferredCurrency={preferredCurrency}
          disabled={loading || googleLoading}
          onStart={() => {
            setErrorMessage(null);
            setGoogleLoading(true);
          }}
          onSuccess={() => router.replace('/(tabs)')}
          onError={(msg) => setErrorMessage(msg)}
          onFinish={() => setGoogleLoading(false)}
        />
      ) : (
        <Pressable
          onPress={() => {
            if (Platform.OS !== 'web') {
              void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
            }
            setErrorMessage(
              'El acceso con Google está listo, pero falta configurar las credenciales OAuth de Google en la aplicación.',
            );
          }}
          style={[
            styles.googleBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          accessibilityRole="button"
        >
          <Ionicons name="logo-google" size={18} color={colors.textPrimary} />
          <Text style={[styles.googleBtnText, { color: colors.textPrimary }]}>
            {mode === 'register' ? 'Registrarme con Google' : 'Continuar con Google'}
          </Text>
        </Pressable>
      )}

      <View style={styles.dividerRow}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <Text style={[styles.dividerText, { color: colors.textMuted }]}>o con tu correo</Text>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <SurfaceCard>
        {mode === 'register' ? (
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Nombre completo</Text>
            <TextInput
              value={fullName}
              onChangeText={setFullName}
              placeholder="Ej. Camila Mendoza"
              placeholderTextColor={colors.textMuted}
              style={[
                styles.input,
                {
                  color: colors.textPrimary,
                  backgroundColor: colors.surfaceMuted,
                  borderColor: colors.border,
                },
              ]}
            />
          </View>
        ) : null}

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Correo electrónico</Text>
          <TextInput
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            keyboardType="email-address"
            placeholder="tu@correo.com"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                color: colors.textPrimary,
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Contraseña</Text>
          <TextInput
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="Mínimo 8 caracteres"
            placeholderTextColor={colors.textMuted}
            style={[
              styles.input,
              {
                color: colors.textPrimary,
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          />
        </View>

        {mode === 'register' ? (
          <View style={styles.field}>
            <Text style={[styles.label, { color: colors.textSecondary }]}>Moneda principal</Text>
            <SegmentedControl
              value={preferredCurrency}
              onChange={setPreferredCurrency}
              options={[
                { value: 'NIO', label: 'C$ Córdobas' },
                { value: 'USD', label: 'US$ Dólares' },
              ]}
            />
          </View>
        ) : null}

        {errorMessage ? (
          <View style={[styles.errorBox, { backgroundColor: colors.riskHighBg }]}>
            <Ionicons name="alert-circle" size={16} color={colors.riskHigh} />
            <Text style={[styles.error, { color: colors.riskHigh }]}>{errorMessage}</Text>
          </View>
        ) : null}

        <Pressable
          onPress={() => void handleSubmit()}
          disabled={loading || googleLoading}
          style={[
            styles.primaryBtn,
            { backgroundColor: colors.accent, opacity: loading || googleLoading ? 0.65 : 1 },
          ]}
        >
          {loading || googleLoading ? (
            <ActivityIndicator color={colors.accentText} />
          ) : (
            <Text style={[styles.primaryBtnText, { color: colors.accentText }]}>
              {mode === 'login' ? 'Entrar' : 'Registrarme'}
            </Text>
          )}
        </Pressable>
      </SurfaceCard>

      <Pressable
        onPress={() => {
          enableDemoMode();
          router.replace('/(tabs)');
        }}
        style={styles.demoLink}
      >
        <Text style={[styles.demoLinkText, { color: colors.textSecondary }]}>
          Continuar explorando en Modo Demo (NIO/USD)
        </Text>
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 6,
  },
  closeBtn: {
    alignSelf: 'flex-end',
    padding: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  googleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    borderWidth: 1,
    borderRadius: radii.md,
    paddingVertical: 14,
    paddingHorizontal: spacing.md,
  },
  googleBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  dividerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dividerLine: {
    flex: 1,
    height: 1,
  },
  dividerText: {
    fontSize: 12,
    fontWeight: '600',
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  error: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  primaryBtn: {
    borderRadius: radii.md,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 4,
  },
  primaryBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  demoLink: {
    alignItems: 'center',
    paddingVertical: spacing.sm,
  },
  demoLinkText: {
    fontSize: 14,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
});
