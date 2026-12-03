import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { type ComponentProps, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenContainer } from '../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../src/components/ui/SurfaceCard';
import {
  useCategoriesQuery,
  useCreateTransactionMutation,
} from '../src/services/core-finance.hooks';
import { useAccountsQuery } from '../src/services/finance-api';
import { useAppStore } from '../src/store/app.store';
import { radii, spacing, useAppTheme } from '../src/theme/theme';
import { type Currency, currencySymbol, formatCurrency } from '../src/utils/formatters';

type IoniconName = ComponentProps<typeof Ionicons>['name'];

const TYPE_OPTIONS = [
  { value: 'EXPENSE' as const, label: 'Gasto' },
  { value: 'INCOME' as const, label: 'Ingreso' },
];

const RECURRENCE_OPTIONS = [
  { value: 'MONTHLY' as const, label: 'Mensual' },
  { value: 'BIWEEKLY' as const, label: 'Quincenal' },
];

const QUICK_AMOUNTS_NIO = ['100', '250', '500', '1000'] as const;
const QUICK_AMOUNTS_USD = ['5', '15', '25', '50'] as const;

const KNOWN_ICONS: Record<string, IoniconName> = {
  'restaurant-outline': 'restaurant-outline',
  'paw-outline': 'paw-outline',
  'car-outline': 'car-outline',
  'home-outline': 'home-outline',
  'medkit-outline': 'medkit-outline',
  'wallet-outline': 'wallet-outline',
  'cart-outline': 'cart-outline',
  'card-outline': 'card-outline',
  'cash-outline': 'cash-outline',
  'cafe-outline': 'cafe-outline',
  'flash-outline': 'flash-outline',
  'pricetag-outline': 'pricetag-outline',
};

function resolveCategoryIcon(iconName: string): IoniconName {
  return KNOWN_ICONS[iconName] ?? 'pricetag-outline';
}

export default function QuickAddModalScreen() {
  const { colors } = useAppTheme();
  const displayCurrency = useAppStore((s) => s.displayCurrency);

  const accountsQuery = useAccountsQuery();
  const categoriesQuery = useCategoriesQuery();
  const createTxMutation = useCreateTransactionMutation();

  const [txType, setTxType] = useState<'EXPENSE' | 'INCOME'>('EXPENSE');
  const [currency, setCurrency] = useState<Currency>(displayCurrency);
  const [amount, setAmount] = useState<string>('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [merchant, setMerchant] = useState<string>('');
  const [isRecurring, setIsRecurring] = useState<boolean>(false);
  const [recurrenceRule, setRecurrenceRule] = useState<'MONTHLY' | 'BIWEEKLY'>('MONTHLY');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const accounts = accountsQuery.data?.accounts ?? [];
  const filteredCategories = useMemo(
    () => (categoriesQuery.data ?? []).filter((cat) => cat.type === txType),
    [categoriesQuery.data, txType],
  );

  // Pre-select first active account automatically (saves 1 tap)
  useEffect(() => {
    if (!selectedAccountId && accounts.length > 0) {
      setSelectedAccountId(accounts[0]!.id);
    }
  }, [accounts, selectedAccountId]);

  // Keep category selection aligned with EXPENSE / INCOME switch
  useEffect(() => {
    if (filteredCategories.length === 0) {
      setSelectedCategoryId(null);
      return;
    }
    const stillValid = filteredCategories.some((c) => c.id === selectedCategoryId);
    if (!stillValid) {
      setSelectedCategoryId(filteredCategories[0]!.id);
    }
  }, [filteredCategories, selectedCategoryId]);

  const toggleCurrency = () => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync();
    }
    setCurrency((prev) => (prev === 'NIO' ? 'USD' : 'NIO'));
  };

  const handleQuickChip = (value: string) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setAmount(value);
    setErrorMessage(null);
  };

  const handleSave = async () => {
    const clean = amount.replace(/,/g, '').trim();
    const num = Number(clean);
    if (!Number.isFinite(num) || num <= 0) {
      setErrorMessage('Ingresa un monto mayor a cero para guardar.');
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning);
      }
      return;
    }
    if (!selectedAccountId) {
      setErrorMessage('Selecciona una cuenta o tarjeta.');
      return;
    }

    setErrorMessage(null);
    const chosenCat = filteredCategories.find((c) => c.id === selectedCategoryId);
    const trimmedMerchant = merchant.trim();

    try {
      await createTxMutation.mutateAsync({
        accountId: selectedAccountId,
        categoryId: selectedCategoryId,
        type: txType,
        amount: num.toFixed(2),
        currency,
        merchant: trimmedMerchant || chosenCat?.name || null,
        description: trimmedMerchant || chosenCat?.name || 'Movimiento rápido',
        isRecurring,
        recurrenceRule: isRecurring ? recurrenceRule : null,
        ingestionSource: 'MANUAL',
      });

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      router.back();
    } catch (err) {
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      setErrorMessage(
        err instanceof Error ? err.message : 'No se pudo guardar el movimiento.',
      );
    }
  };

  const quickChips = currency === 'NIO' ? QUICK_AMOUNTS_NIO : QUICK_AMOUNTS_USD;

  return (
    <ScreenContainer>
      {/* Modal Top Bar */}
      <View style={styles.topBar}>
        <Pressable
          onPress={() => router.back()}
          style={[
            styles.iconCircle,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          accessibilityRole="button"
          accessibilityLabel="Cerrar registro rápido"
        >
          <Ionicons name="close" size={20} color={colors.textPrimary} />
        </Pressable>

        <Text style={[styles.topTitle, { color: colors.textPrimary }]}>Registro rápido</Text>

        <Pressable
          onPress={() => {
            if (Platform.OS !== 'web') void Haptics.selectionAsync();
            router.replace('/ingest');
          }}
          style={[
            styles.smsPill,
            { backgroundColor: colors.accentSoft, borderColor: colors.border },
          ]}
        >
          <Ionicons name="chatbox-ellipses-outline" size={14} color={colors.accent} />
          <Text style={[styles.smsPillText, { color: colors.accent }]}>Pegar SMS</Text>
        </Pressable>
      </View>

      {/* Step 1: Type + Big Amount Input */}
      <SurfaceCard>
        <SegmentedControl options={TYPE_OPTIONS} value={txType} onChange={setTxType} />

        <View style={styles.amountHeroRow}>
          <Pressable
            onPress={toggleCurrency}
            style={[
              styles.currencyToggle,
              { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
            ]}
            accessibilityRole="button"
          >
            <Text style={[styles.currencyToggleText, { color: colors.accent }]}>
              {currencySymbol(currency)}
            </Text>
            <Ionicons name="swap-horizontal" size={14} color={colors.textMuted} />
          </Pressable>

          <TextInput
            value={amount}
            onChangeText={(txt) => {
              setAmount(txt);
              setErrorMessage(null);
            }}
            placeholder="0.00"
            placeholderTextColor={colors.textMuted}
            keyboardType="decimal-pad"
            autoFocus
            style={[styles.heroInput, { color: colors.textPrimary }]}
          />
        </View>

        <View style={styles.chipsRow}>
          {quickChips.map((chip) => {
            const active = amount === chip;
            return (
              <Pressable
                key={chip}
                onPress={() => handleQuickChip(chip)}
                style={[
                  styles.quickChip,
                  {
                    backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                    borderColor: active ? colors.accent : colors.border,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.quickChipText,
                    { color: active ? colors.accent : colors.textSecondary },
                  ]}
                >
                  +{currencySymbol(currency)} {chip}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SurfaceCard>

      {/* Step 2: Visual Category Grid */}
      <SurfaceCard delayMs={40}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Categoría</Text>
          <Text style={[styles.stepHint, { color: colors.textMuted }]}>Toque 2</Text>
        </View>

        <View style={styles.categoryGrid}>
          {filteredCategories.map((cat) => {
            const selected = cat.id === selectedCategoryId;
            return (
              <Pressable
                key={cat.id}
                onPress={() => {
                  if (Platform.OS !== 'web') void Haptics.selectionAsync();
                  setSelectedCategoryId(cat.id);
                }}
                style={[
                  styles.categoryTile,
                  {
                    backgroundColor: selected ? colors.accentSoft : colors.surfaceMuted,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}
              >
                <View style={[styles.catIconBadge, { backgroundColor: `${cat.color}22` }]}>
                  <Ionicons
                    name={resolveCategoryIcon(cat.icon)}
                    size={20}
                    color={cat.color}
                  />
                </View>
                <Text
                  style={[
                    styles.catLabel,
                    {
                      color: selected ? colors.textPrimary : colors.textSecondary,
                      fontWeight: selected ? '700' : '600',
                    },
                  ]}
                  numberOfLines={1}
                >
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </SurfaceCard>

      {/* Account Pill Strip + Optional Details */}
      <SurfaceCard delayMs={80}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Cuenta o tarjeta</Text>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.accountsStrip}
        >
          {accounts.map((acc) => {
            const selected = acc.id === selectedAccountId;
            return (
              <Pressable
                key={acc.id}
                onPress={() => {
                  if (Platform.OS !== 'web') void Haptics.selectionAsync();
                  setSelectedAccountId(acc.id);
                }}
                style={[
                  styles.accountPill,
                  {
                    backgroundColor: selected ? colors.accentSoft : colors.surfaceMuted,
                    borderColor: selected ? colors.accent : colors.border,
                  },
                ]}
              >
                <Ionicons
                  name={acc.type === 'CREDIT_CARD' ? 'card-outline' : 'wallet-outline'}
                  size={15}
                  color={selected ? colors.accent : colors.textSecondary}
                />
                <View>
                  <Text style={[styles.accountPillName, { color: colors.textPrimary }]}>
                    {acc.name}
                  </Text>
                  <Text style={[styles.accountPillBal, { color: colors.textMuted }]}>
                    {formatCurrency(acc.balance, acc.currency)}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </ScrollView>

        <TextInput
          value={merchant}
          onChangeText={setMerchant}
          placeholder="Comercio o nota breve (ej. La Colonia, Gasolinera UNO)"
          placeholderTextColor={colors.textMuted}
          style={[
            styles.noteInput,
            {
              backgroundColor: colors.surfaceMuted,
              borderColor: colors.border,
              color: colors.textPrimary,
            },
          ]}
        />

        <View style={styles.recurringRow}>
          <View style={styles.recurringLabelWrap}>
            <Ionicons name="repeat-outline" size={18} color={colors.textSecondary} />
            <Text style={[styles.recurringLabel, { color: colors.textPrimary }]}>
              Gasto / ingreso recurrente
            </Text>
          </View>
          <Switch
            value={isRecurring}
            onValueChange={(next) => {
              if (Platform.OS !== 'web') void Haptics.selectionAsync();
              setIsRecurring(next);
            }}
            trackColor={{ false: colors.border, true: colors.accent }}
            thumbColor="#FFFFFF"
          />
        </View>

        {isRecurring ? (
          <SegmentedControl
            options={RECURRENCE_OPTIONS}
            value={recurrenceRule}
            onChange={setRecurrenceRule}
          />
        ) : null}
      </SurfaceCard>

      {errorMessage ? (
        <View style={[styles.errorBox, { backgroundColor: colors.riskHighBg }]}>
          <Ionicons name="alert-circle" size={16} color={colors.riskHigh} />
          <Text style={[styles.errorText, { color: colors.riskHigh }]}>{errorMessage}</Text>
        </View>
      ) : null}

      {/* Step 3: Instant Save Button */}
      <Pressable
        onPress={() => void handleSave()}
        disabled={createTxMutation.isPending}
        style={[
          styles.saveButton,
          {
            backgroundColor: colors.accent,
            opacity: createTxMutation.isPending ? 0.65 : 1,
          },
        ]}
        accessibilityRole="button"
      >
        {createTxMutation.isPending ? (
          <ActivityIndicator size="small" color={colors.accentText} />
        ) : (
          <>
            <Ionicons name="checkmark-circle-outline" size={20} color={colors.accentText} />
            <Text style={[styles.saveButtonText, { color: colors.accentText }]}>
              Guardar {txType === 'EXPENSE' ? 'gasto' : 'ingreso'}
            </Text>
          </>
        )}
      </Pressable>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  smsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  smsPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  amountHeroRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 6,
  },
  currencyToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  currencyToggleText: {
    fontSize: 18,
    fontWeight: '800',
  },
  heroInput: {
    flex: 1,
    fontSize: 34,
    fontWeight: '800',
    letterSpacing: -1,
    paddingVertical: 4,
  },
  chipsRow: {
    flexDirection: 'row',
    gap: 8,
  },
  quickChip: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 8,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  quickChipText: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  stepHint: {
    fontSize: 11,
    fontWeight: '600',
  },
  categoryGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  categoryTile: {
    width: '31.4%',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 6,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 6,
  },
  catIconBadge: {
    width: 38,
    height: 38,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  catLabel: {
    fontSize: 12,
  },
  accountsStrip: {
    gap: 8,
    paddingVertical: 2,
  },
  accountPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  accountPillName: {
    fontSize: 13,
    fontWeight: '700',
  },
  accountPillBal: {
    fontSize: 11,
  },
  noteInput: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 12,
    fontSize: 14,
  },
  recurringRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 2,
  },
  recurringLabelWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  recurringLabel: {
    fontSize: 14,
    fontWeight: '600',
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: spacing.sm,
    borderRadius: radii.sm,
  },
  errorText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 16,
    borderRadius: radii.md,
  },
  saveButtonText: {
    fontSize: 16,
    fontWeight: '800',
  },
});
