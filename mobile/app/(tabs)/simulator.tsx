import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { CashflowComparisonChart } from '../../src/components/charts/CashflowComparisonChart';
import { AiAdviceCard } from '../../src/components/simulator/AiAdviceCard';
import { RiskTrafficLight } from '../../src/components/ui/RiskTrafficLight';
import { ScreenContainer } from '../../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../../src/components/ui/SurfaceCard';
import {
  type PurchasePaymentMethod,
  type PurchaseSimulationRequest,
  useAccountsQuery,
  usePurchaseAiAdviceMutation,
  usePurchaseSimulationMutation,
} from '../../src/services/finance-api';
import { useAppStore } from '../../src/store/app.store';
import { radii, spacing, useAppTheme } from '../../src/theme/theme';
import { type Currency, currencySymbol, formatCurrency } from '../../src/utils/formatters';

const INSTALLMENT_PRESETS = [3, 6, 12, 18, 24] as const;

export default function PurchaseSimulatorScreen() {
  const { colors } = useAppTheme();
  const displayCurrency = useAppStore((s) => s.displayCurrency);
  const { data: accountsOverview } = useAccountsQuery();

  const creditCards = useMemo(
    () => (accountsOverview?.accounts ?? []).filter((acc) => acc.type === 'CREDIT_CARD'),
    [accountsOverview],
  );

  const [description, setDescription] = useState('');
  const [amountInput, setAmountInput] = useState('12000');
  const [currency, setCurrency] = useState<Currency>(displayCurrency);
  const [paymentMethod, setPaymentMethod] = useState<PurchasePaymentMethod>('CREDIT_INSTALLMENTS');
  const [installmentsCount, setInstallmentsCount] = useState<number>(6);
  const [monthlyInterestRate, setMonthlyInterestRate] = useState('0');
  const [selectedCardId, setSelectedCardId] = useState<string | null>(null);
  const [validationError, setValidationError] = useState<string | null>(null);

  const simulateMutation = usePurchaseSimulationMutation();
  const aiAdviceMutation = usePurchaseAiAdviceMutation();

  const buildPayload = (): PurchaseSimulationRequest | null => {
    const cleaned = amountInput.replace(/,/g, '').trim();
    const numeric = Number(cleaned);
    if (!cleaned || !Number.isFinite(numeric) || numeric <= 0) {
      setValidationError('Ingresa un monto válido mayor que cero.');
      return null;
    }

    const rateNum = Number(monthlyInterestRate.replace(/,/g, '').trim() || '0');
    if (!Number.isFinite(rateNum) || rateNum < 0) {
      setValidationError('La tasa de interés mensual no puede ser negativa.');
      return null;
    }

    setValidationError(null);
    return {
      ...(description.trim() ? { description: description.trim() } : {}),
      amount: numeric.toFixed(2),
      currency,
      paymentMethod,
      ...(paymentMethod === 'CREDIT_INSTALLMENTS'
        ? {
            installmentsCount,
            monthlyInterestRate: rateNum.toFixed(2),
            cardAccountId: selectedCardId ?? creditCards[0]?.id ?? null,
          }
        : {
            installmentsCount: 1,
            monthlyInterestRate: '0.00',
          }),
      horizonMonths: 6,
    };
  };

  const handleSimulate = () => {
    const payload = buildPayload();
    if (!payload) return;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    aiAdviceMutation.reset();
    simulateMutation.mutate(payload);
  };

  const handleAskAi = () => {
    const payload = buildPayload();
    if (!payload) return;
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    }
    aiAdviceMutation.mutate(payload);
  };

  const simulation = aiAdviceMutation.data?.simulation ?? simulateMutation.data ?? null;

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>SIMULADOR FINANCIERO</Text>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          ¿Me conviene comprarlo?
        </Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Evalúa el impacto en tu liquidez a 6 meses antes de comprometer tus quincenas.
        </Text>
      </View>

      <SurfaceCard>
        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>
            ¿Qué piensas comprar? (opcional)
          </Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Ej. Laptop, Refrigeradora, Celular..."
            placeholderTextColor={colors.textMuted}
            style={[
              styles.textInput,
              {
                color: colors.textPrimary,
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Monto</Text>
          <View
            style={[
              styles.amountRow,
              {
                backgroundColor: colors.surfaceMuted,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.currencyPrefix, { color: colors.accent }]}>
              {currencySymbol(currency)}
            </Text>
            <TextInput
              value={amountInput}
              onChangeText={setAmountInput}
              keyboardType="decimal-pad"
              placeholder="0.00"
              placeholderTextColor={colors.textMuted}
              style={[styles.amountInput, { color: colors.textPrimary }]}
            />
          </View>
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Moneda</Text>
          <SegmentedControl
            value={currency}
            onChange={setCurrency}
            options={[
              { value: 'NIO', label: 'C$ Córdobas' },
              { value: 'USD', label: 'US$ Dólares' },
            ]}
          />
        </View>

        <View style={styles.field}>
          <Text style={[styles.label, { color: colors.textSecondary }]}>Forma de pago</Text>
          <SegmentedControl
            value={paymentMethod}
            onChange={setPaymentMethod}
            options={[
              { value: 'CASH', label: 'De contado', subtitle: 'Pago único' },
              { value: 'CREDIT_INSTALLMENTS', label: 'En cuotas', subtitle: 'Tarjeta / Tasa 0' },
            ]}
          />
        </View>

        {paymentMethod === 'CREDIT_INSTALLMENTS' ? (
          <View style={styles.installmentOptions}>
            <View style={styles.field}>
              <Text style={[styles.label, { color: colors.textSecondary }]}>Plazo (meses)</Text>
              <View style={styles.chipRow}>
                {INSTALLMENT_PRESETS.map((months) => {
                  const active = installmentsCount === months;
                  return (
                    <Pressable
                      key={months}
                      onPress={() => {
                        if (Platform.OS !== 'web') void Haptics.selectionAsync();
                        setInstallmentsCount(months);
                      }}
                      style={[
                        styles.chip,
                        {
                          backgroundColor: active ? colors.accent : colors.surfaceMuted,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipText,
                          { color: active ? colors.accentText : colors.textPrimary },
                        ]}
                      >
                        {months}m
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            <View style={styles.field}>
              <View style={styles.interestHeader}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>
                  Interés mensual (%)
                </Text>
                <Pressable
                  onPress={() => setMonthlyInterestRate('0')}
                  style={[styles.zeroRatePill, { backgroundColor: colors.accentSoft }]}
                >
                  <Text style={[styles.zeroRateText, { color: colors.accent }]}>Tasa 0%</Text>
                </Pressable>
              </View>
              <TextInput
                value={monthlyInterestRate}
                onChangeText={setMonthlyInterestRate}
                keyboardType="decimal-pad"
                placeholder="0.00"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.textInput,
                  {
                    color: colors.textPrimary,
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
              />
            </View>

            {creditCards.length > 0 ? (
              <View style={styles.field}>
                <Text style={[styles.label, { color: colors.textSecondary }]}>Tarjeta</Text>
                <View style={styles.chipRow}>
                  {creditCards.map((card) => {
                    const active = (selectedCardId ?? creditCards[0]?.id) === card.id;
                    return (
                      <Pressable
                        key={card.id}
                        onPress={() => setSelectedCardId(card.id)}
                        style={[
                          styles.cardChip,
                          {
                            backgroundColor: active ? colors.accentSoft : colors.surfaceMuted,
                            borderColor: active ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.cardChipText,
                            { color: active ? colors.accent : colors.textPrimary },
                          ]}
                        >
                          {card.name} ({card.currency})
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
              </View>
            ) : null}
          </View>
        ) : null}

        {validationError ? (
          <Text style={[styles.errorText, { color: colors.riskHigh }]}>{validationError}</Text>
        ) : null}

        {simulateMutation.isError ? (
          <Text style={[styles.errorText, { color: colors.riskHigh }]}>
            {simulateMutation.error.message}
          </Text>
        ) : null}

        <Pressable
          onPress={handleSimulate}
          disabled={simulateMutation.isPending}
          style={[styles.primaryButton, { backgroundColor: colors.accent }]}
        >
          {simulateMutation.isPending ? (
            <ActivityIndicator color={colors.accentText} />
          ) : (
            <>
              <Ionicons name="calculator-outline" size={18} color={colors.accentText} />
              <Text style={[styles.primaryButtonText, { color: colors.accentText }]}>
                Simular impacto
              </Text>
            </>
          )}
        </Pressable>
      </SurfaceCard>

      {simulation ? (
        <View style={styles.resultsStack}>
          {/* 1. Viability traffic light */}
          <RiskTrafficLight
            level={simulation.riskAssessment.level}
            committedIncomePercentage={simulation.riskAssessment.committedIncomePercentage}
            debtToIncomePercentage={simulation.riskAssessment.debtToIncomePercentage}
            reasons={simulation.riskAssessment.reasons}
          />

          {/* 2. Compact financial metrics */}
          <SurfaceCard delayMs={60}>
            <View style={styles.kpiGrid}>
              <View style={styles.kpiItem}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>
                  {simulation.purchase.paymentMethod === 'CASH'
                    ? 'Desembolso único'
                    : `Cuota (${simulation.purchase.installmentsCount}m)`}
                </Text>
                <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                  {formatCurrency(
                    simulation.purchase.monthlyInstallment,
                    simulation.preferredCurrency,
                  )}
                </Text>
              </View>
              <View style={styles.kpiItem}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Total a pagar</Text>
                <Text style={[styles.kpiValue, { color: colors.textPrimary }]}>
                  {formatCurrency(simulation.purchase.totalPayable, simulation.preferredCurrency)}
                </Text>
              </View>
              <View style={styles.kpiItem}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Intereses</Text>
                <Text style={[styles.kpiValue, { color: colors.textSecondary }]}>
                  {formatCurrency(simulation.purchase.totalInterest, simulation.preferredCurrency)}
                </Text>
              </View>
              <View style={styles.kpiItem}>
                <Text style={[styles.kpiLabel, { color: colors.textMuted }]}>Saldo al mes 6</Text>
                <Text style={[styles.kpiValue, { color: colors.accent }]}>
                  {formatCurrency(
                    simulation.monthlyProjections[simulation.monthlyProjections.length - 1]
                      ?.withPurchaseEndingBalance ?? '0.00',
                    simulation.preferredCurrency,
                  )}
                </Text>
              </View>
            </View>
          </SurfaceCard>

          {/* 3. Before vs After 6-month Cashflow SVG Chart */}
          <SurfaceCard delayMs={100}>
            <CashflowComparisonChart
              labels={simulation.chartData.labels}
              baselineSeries={simulation.chartData.baselineBalanceSeries}
              simulatedSeries={simulation.chartData.simulatedBalanceSeries}
              currency={simulation.preferredCurrency}
              riskLevel={simulation.riskAssessment.level}
            />
          </SurfaceCard>

          {/* 4. Ask AI Advisor CTA */}
          <Pressable
            onPress={handleAskAi}
            disabled={aiAdviceMutation.isPending}
            style={[
              styles.aiButton,
              {
                backgroundColor: colors.surface,
                borderColor: colors.accent,
              },
            ]}
          >
            {aiAdviceMutation.isPending ? (
              <ActivityIndicator color={colors.accent} />
            ) : (
              <>
                <Ionicons name="sparkles" size={18} color={colors.accent} />
                <Text style={[styles.aiButtonText, { color: colors.accent }]}>
                  Pedir consejo a la IA
                </Text>
              </>
            )}
          </Pressable>

          {aiAdviceMutation.isError ? (
            <Text style={[styles.errorText, { color: colors.riskHigh }]}>
              {aiAdviceMutation.error.message}
            </Text>
          ) : null}

          {aiAdviceMutation.data ? <AiAdviceCard adviceResponse={aiAdviceMutation.data} /> : null}
        </View>
      ) : null}
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 4,
  },
  eyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  field: {
    gap: 6,
  },
  label: {
    fontSize: 13,
    fontWeight: '600',
  },
  textInput: {
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  amountRow: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 14,
    paddingVertical: 6,
    gap: 8,
  },
  currencyPrefix: {
    fontSize: 22,
    fontWeight: '800',
  },
  amountInput: {
    flex: 1,
    fontSize: 26,
    fontWeight: '800',
    paddingVertical: 6,
  },
  installmentOptions: {
    gap: spacing.sm + 2,
    marginTop: 4,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  chipText: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  cardChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  interestHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  zeroRatePill: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  zeroRateText: {
    fontSize: 12,
    fontWeight: '700',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '600',
  },
  primaryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radii.md,
    marginTop: 4,
  },
  primaryButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
  resultsStack: {
    gap: spacing.md,
  },
  kpiGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: spacing.sm,
  },
  kpiItem: {
    width: '47%',
    gap: 2,
  },
  kpiLabel: {
    fontSize: 12,
    fontWeight: '500',
  },
  kpiValue: {
    fontSize: 16,
    fontWeight: '800',
  },
  aiButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 14,
    borderRadius: radii.md,
    borderWidth: 1.5,
  },
  aiButtonText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
