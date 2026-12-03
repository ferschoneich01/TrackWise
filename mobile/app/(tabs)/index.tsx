import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { BudgetProgressCard } from '../../src/components/dashboard/BudgetProgressCard';
import { ScreenContainer } from '../../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../../src/components/ui/SurfaceCard';
import {
  useCategoriesQuery,
  useMonthlyBudgetsQuery,
  useRecentTransactionsQuery,
} from '../../src/services/core-finance.hooks';
import { useAccountsQuery } from '../../src/services/finance-api';
import { useAppStore } from '../../src/store/app.store';
import { radii, spacing, useAppTheme } from '../../src/theme/theme';
import { formatCurrency, formatSpanishDate } from '../../src/utils/formatters';

export default function DashboardScreen() {
  const { colors } = useAppTheme();
  const { user, isDemoMode, displayCurrency, setDisplayCurrency, logout } = useAppStore();

  const { data: accountsData } = useAccountsQuery();
  const { data: budgetsData } = useMonthlyBudgetsQuery();
  const { data: transactionsData } = useRecentTransactionsQuery(6);
  const { data: categories } = useCategoriesQuery();

  const activeCurrency = accountsData?.preferredCurrency ?? displayCurrency;

  const categoryMap = new Map((categories ?? []).map((c) => [c.id, c]));

  const openModal = (path: '/quick-add' | '/ingest') => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    router.push(path);
  };

  return (
    <ScreenContainer>
      {/* Header */}
      <View style={styles.headerRow}>
        <View>
          <Text style={[styles.greeting, { color: colors.textSecondary }]}>
            {user ? `Hola, ${user.fullName}` : 'TrackWise Nicaragua'}
          </Text>
          <Text style={[styles.title, { color: colors.textPrimary }]}>Dashboard</Text>
        </View>
        <Pressable
          onPress={() => {
            if (isDemoMode) {
              router.push('/(auth)/login');
            } else {
              void logout();
            }
          }}
          style={[
            styles.modeBadge,
            {
              backgroundColor: isDemoMode ? colors.accentSoft : colors.surfaceMuted,
              borderColor: colors.border,
            },
          ]}
        >
          <Text
            style={[
              styles.modeText,
              { color: isDemoMode ? colors.accent : colors.textPrimary },
            ]}
          >
            {isDemoMode ? 'Modo Demo • Entrar' : 'Salir'}
          </Text>
        </Pressable>
      </View>

      {/* Currency Switcher (NIO / USD) */}
      <SegmentedControl
        value={displayCurrency}
        onChange={setDisplayCurrency}
        options={[
          { value: 'NIO', label: 'Córdobas (C$)' },
          { value: 'USD', label: 'Dólares (US$)' },
        ]}
      />

      {/* Consolidated Balance Hero Card */}
      <SurfaceCard>
        <View style={styles.heroTop}>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Liquidez disponible
          </Text>
          <View style={[styles.ratePill, { backgroundColor: colors.surfaceMuted }]}>
            <Text style={[styles.rateText, { color: colors.textSecondary }]}>
              1 US$ = C$ {accountsData?.exchangeRateUsed ?? '36.6243'}
            </Text>
          </View>
        </View>
        <Text style={[styles.heroAmount, { color: colors.textPrimary }]}>
          {formatCurrency(accountsData?.totalLiquidBalance ?? '0.00', activeCurrency)}
        </Text>

        <View style={[styles.kpiStrip, { borderTopColor: colors.border }]}>
          <View style={styles.kpiCol}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Deuda tarjetas</Text>
            <Text style={[styles.kpiValue, { color: colors.riskHigh }]}>
              {formatCurrency(accountsData?.totalCreditCardDebt ?? '0.00', activeCurrency)}
            </Text>
          </View>
          <View style={styles.kpiCol}>
            <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Balance neto</Text>
            <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
              {formatCurrency(accountsData?.netWorth ?? '0.00', activeCurrency)}
            </Text>
          </View>
        </View>
      </SurfaceCard>

      {/* Fast Actions: <3-tap Quick Entry & SMS/CSV Ingestion */}
      <View style={styles.quickActionsRow}>
        <Pressable
          onPress={() => openModal('/quick-add')}
          style={[styles.primaryAction, { backgroundColor: colors.accent }]}
        >
          <Ionicons name="add-circle" size={20} color={colors.accentText} />
          <Text style={[styles.primaryActionText, { color: colors.accentText }]}>
            Gasto rápido
          </Text>
        </Pressable>

        <Pressable
          onPress={() => openModal('/ingest')}
          style={[
            styles.secondaryAction,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Ionicons name="document-text-outline" size={19} color={colors.accent} />
          <Text style={[styles.secondaryActionText, { color: colors.textPrimary }]}>
            SMS / CSV
          </Text>
        </Pressable>
      </View>

      {/* Monthly Budgets (% consumed) */}
      {budgetsData ? (
        <BudgetProgressCard
          categories={budgetsData.categories}
          overallConsumedPercentage={budgetsData.summary.overallConsumedPercentage}
        />
      ) : null}

      {/* Recent Transactions */}
      <SurfaceCard delayMs={100}>
        <View style={styles.sectionHeader}>
          <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
            Movimientos recientes
          </Text>
          <Text style={[styles.sectionCount, { color: colors.textMuted }]}>
            {transactionsData?.total ?? 0} total
          </Text>
        </View>

        {(transactionsData?.items ?? []).length === 0 ? (
          <Text style={[styles.emptyText, { color: colors.textSecondary }]}>
            Aún no registras movimientos. Toca &quot;Gasto rápido&quot; para añadir uno en menos de 3 toques.
          </Text>
        ) : (
          <View style={styles.txList}>
            {(transactionsData?.items ?? []).map((tx) => {
              const cat = tx.categoryId ? categoryMap.get(tx.categoryId) : undefined;
              const isIncome = tx.type === 'INCOME';
              const isCardPay = tx.type === 'CREDIT_CARD_PAYMENT';
              const sign = isIncome ? '+' : '-';

              return (
                <View
                  key={tx.id}
                  style={[styles.txRow, { borderBottomColor: colors.border }]}
                >
                  <View
                    style={[
                      styles.txIconBox,
                      { backgroundColor: colors.surfaceMuted },
                    ]}
                  >
                    <Ionicons
                      name={
                        isCardPay
                          ? 'card-outline'
                          : isIncome
                            ? 'arrow-down-circle-outline'
                            : 'pricetag-outline'
                      }
                      size={18}
                      color={cat?.color ?? colors.accent}
                    />
                  </View>

                  <View style={styles.txInfo}>
                    <Text
                      numberOfLines={1}
                      style={[styles.txTitle, { color: colors.textPrimary }]}
                    >
                      {tx.merchant || tx.description || 'Movimiento'}
                    </Text>
                    <Text style={[styles.txMeta, { color: colors.textMuted }]}>
                      {cat?.name ?? (isCardPay ? 'Pago de tarjeta' : 'Sin categoría')} •{' '}
                      {formatSpanishDate(tx.transactionDate)}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.txAmount,
                      {
                        color: isIncome
                          ? colors.riskLow
                          : isCardPay
                            ? colors.accent
                            : colors.textPrimary,
                      },
                    ]}
                  >
                    {sign}
                    {formatCurrency(tx.amount, tx.currency)}
                  </Text>
                </View>
              );
            })}
          </View>
        )}
      </SurfaceCard>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 10,
  },
  greeting: {
    fontSize: 13,
    fontWeight: '600',
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.4,
  },
  modeBadge: {
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  modeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  ratePill: {
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  rateText: {
    fontSize: 11,
    fontWeight: '600',
  },
  heroAmount: {
    fontSize: 33,
    fontWeight: '800',
    letterSpacing: -0.9,
  },
  kpiStrip: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: spacing.sm + 2,
    marginTop: 4,
    gap: spacing.md,
  },
  kpiCol: {
    flex: 1,
    gap: 2,
  },
  kpiLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  kpiValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  primaryAction: {
    flex: 1.3,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radii.md,
  },
  primaryActionText: {
    fontSize: 15,
    fontWeight: '700',
  },
  secondaryAction: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
    paddingVertical: 14,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  sectionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  sectionCount: {
    fontSize: 12,
    fontWeight: '600',
  },
  emptyText: {
    fontSize: 13,
    lineHeight: 19,
  },
  txList: {
    gap: 2,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 10,
  },
  txIconBox: {
    width: 36,
    height: 36,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txInfo: {
    flex: 1,
    gap: 2,
  },
  txTitle: {
    fontSize: 14,
    fontWeight: '600',
  },
  txMeta: {
    fontSize: 12,
  },
  txAmount: {
    fontSize: 14,
    fontWeight: '800',
  },
});
