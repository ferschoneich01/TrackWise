import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ScreenContainer } from '../../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../../src/components/ui/SurfaceCard';
import {
  useCreditCardSummariesQuery,
  usePayCreditCardMutation,
} from '../../src/services/core-finance.hooks';
import type { CreditCardSummaryItem } from '../../src/services/demo-data.store';
import { useAccountsQuery } from '../../src/services/finance-api';
import { useAppStore } from '../../src/store/app.store';
import { radii, spacing, useAppTheme } from '../../src/theme/theme';
import {
  type Currency,
  currencySymbol,
  formatCurrency,
  formatSpanishDate,
} from '../../src/utils/formatters';

const CURRENCY_OPTIONS = [
  { value: 'NIO' as const, label: 'C$ Córdobas' },
  { value: 'USD' as const, label: 'US$ Dólares' },
];

export default function CreditCardsScreen() {
  const { colors } = useAppTheme();
  const displayCurrency = useAppStore((s) => s.displayCurrency);

  const cardsQuery = useCreditCardSummariesQuery();
  const accountsQuery = useAccountsQuery();
  const payMutation = usePayCreditCardMutation();

  const liquidAccounts = useMemo(
    () => (accountsQuery.data?.accounts ?? []).filter((acc) => acc.type !== 'CREDIT_CARD'),
    [accountsQuery.data],
  );

  // Payment Modal State
  const [selectedCard, setSelectedCard] = useState<CreditCardSummaryItem | null>(null);
  const [sourceAccountId, setSourceAccountId] = useState<string>('');
  const [payAmount, setPayAmount] = useState<string>('');
  const [payCurrency, setPayCurrency] = useState<Currency>('NIO');
  const [payError, setPayError] = useState<string | null>(null);
  const [feedbackBanner, setFeedbackBanner] = useState<string | null>(null);

  const openPaymentModal = (card: CreditCardSummaryItem) => {
    if (Platform.OS !== 'web') {
      void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    }
    setSelectedCard(card);
    setPayCurrency(card.currency);
    const defaultAmount =
      Number(card.noInterestPayment) > 0 ? card.noInterestPayment : card.currentBalance;
    setPayAmount(defaultAmount);
    setSourceAccountId(liquidAccounts[0]?.id ?? '');
    setPayError(null);
  };

  const closePaymentModal = () => {
    setSelectedCard(null);
    setPayError(null);
  };

  const applyPresetAmount = (amount: string, currency: Currency) => {
    if (Platform.OS !== 'web') {
      void Haptics.selectionAsync();
    }
    setPayCurrency(currency);
    setPayAmount(amount);
    setPayError(null);
  };

  const handleConfirmPayment = async () => {
    if (!selectedCard) return;

    const cleanAmount = payAmount.replace(/,/g, '').trim();
    const numeric = Number(cleanAmount);
    if (!Number.isFinite(numeric) || numeric <= 0) {
      setPayError('Ingresa un monto válido mayor a cero.');
      return;
    }
    if (!sourceAccountId) {
      setPayError('Selecciona una cuenta de débito o efectivo para realizar el pago.');
      return;
    }

    setPayError(null);
    try {
      await payMutation.mutateAsync({
        cardAccountId: selectedCard.accountId,
        sourceAccountId,
        amount: numeric.toFixed(2),
        currency: payCurrency,
        description: `Pago a ${selectedCard.accountName}`,
      });

      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      }
      setFeedbackBanner(
        `Pago de ${formatCurrency(numeric, payCurrency)} aplicado a ${selectedCard.accountName}.`,
      );
      closePaymentModal();
    } catch (error) {
      if (Platform.OS !== 'web') {
        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
      }
      setPayError(
        error instanceof Error ? error.message : 'No se pudo procesar el pago de la tarjeta.',
      );
    }
  };

  const cards = cardsQuery.data ?? [];

  return (
    <ScreenContainer>
      {/* Header */}
      <View style={styles.header}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Tarjetas de Crédito</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Fechas de corte, cuotas Tasa 0 y monto exacto para no pagar intereses.
        </Text>
      </View>

      {/* Consolidated Debt Banner */}
      <SurfaceCard style={{ backgroundColor: colors.surfaceElevated }}>
        <View style={styles.summaryRow}>
          <View style={styles.summaryCol}>
            <Text style={[styles.summaryLabel, { color: colors.textMuted }]}>
              Deuda total en tarjetas ({displayCurrency})
            </Text>
            <Text style={[styles.summaryValue, { color: colors.riskHigh }]}>
              {accountsQuery.data
                ? formatCurrency(accountsQuery.data.totalCreditCardDebt, displayCurrency)
                : formatCurrency(0, displayCurrency)}
            </Text>
          </View>
          <View
            style={[
              styles.countPill,
              { backgroundColor: colors.accentSoft, borderColor: colors.border },
            ]}
          >
            <Ionicons name="card-outline" size={16} color={colors.accent} />
            <Text style={[styles.countPillText, { color: colors.accent }]}>
              {cards.length} {cards.length === 1 ? 'activa' : 'activas'}
            </Text>
          </View>
        </View>
      </SurfaceCard>

      {feedbackBanner ? (
        <View
          style={[
            styles.feedbackBanner,
            { backgroundColor: colors.riskLowBg, borderColor: colors.riskLow },
          ]}
        >
          <Ionicons name="checkmark-circle" size={18} color={colors.riskLow} />
          <Text style={[styles.feedbackText, { color: colors.riskLow }]}>{feedbackBanner}</Text>
          <Pressable onPress={() => setFeedbackBanner(null)} hitSlop={8}>
            <Ionicons name="close" size={16} color={colors.riskLow} />
          </Pressable>
        </View>
      ) : null}

      {cardsQuery.isLoading ? (
        <View style={styles.loadingWrap}>
          <ActivityIndicator size="large" color={colors.accent} />
          <Text style={[styles.loadingText, { color: colors.textSecondary }]}>
            Calculando ciclos de corte y cuotas...
          </Text>
        </View>
      ) : cards.length === 0 ? (
        <SurfaceCard>
          <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
            Sin tarjetas registradas
          </Text>
          <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
            Cuando agregues una tarjeta de crédito, TrackWise calculará automáticamente tu pago de
            contado, cuotas vigentes y días para el vencimiento.
          </Text>
        </SurfaceCard>
      ) : (
        cards.map((card, idx) => {
          const utilNum = Math.min(100, Math.max(0, Number(card.utilizationPercentage) || 0));
          const utilColor =
            utilNum >= 75 ? colors.riskHigh : utilNum >= 40 ? colors.riskMedium : colors.riskLow;
          const isUrgent = card.daysUntilDue <= 5;

          return (
            <SurfaceCard key={card.accountId} delayMs={idx * 60}>
              {/* Top Row: Name + Institution + Days Until Due */}
              <View style={styles.cardHeader}>
                <View style={styles.cardTitleWrap}>
                  <View style={styles.institutionRow}>
                    <Text style={[styles.institutionTag, { color: colors.accent }]}>
                      {card.institution ?? 'Tarjeta'} • {card.currency}
                    </Text>
                  </View>
                  <Text style={[styles.cardName, { color: colors.textPrimary }]}>
                    {card.accountName}
                  </Text>
                </View>

                <View
                  style={[
                    styles.dueBadge,
                    {
                      backgroundColor: isUrgent ? colors.riskHighBg : colors.surfaceMuted,
                    },
                  ]}
                >
                  <Ionicons
                    name="time-outline"
                    size={13}
                    color={isUrgent ? colors.riskHigh : colors.textSecondary}
                  />
                  <Text
                    style={[
                      styles.dueBadgeText,
                      { color: isUrgent ? colors.riskHigh : colors.textSecondary },
                    ]}
                  >
                    {card.daysUntilDue <= 0
                      ? 'Vence hoy'
                      : `Faltan ${card.daysUntilDue} d`}
                  </Text>
                </View>
              </View>

              {/* Balance & Utilization Progress */}
              <View style={styles.balanceRow}>
                <View>
                  <Text style={[styles.microLabel, { color: colors.textMuted }]}>Saldo actual</Text>
                  <Text style={[styles.balanceAmount, { color: colors.textPrimary }]}>
                    {formatCurrency(card.currentBalance, card.currency)}
                  </Text>
                </View>
                <View style={styles.availableRight}>
                  <Text style={[styles.microLabel, { color: colors.textMuted }]}>Disponible</Text>
                  <Text style={[styles.availableAmount, { color: colors.riskLow }]}>
                    {formatCurrency(card.availableCredit, card.currency)}
                  </Text>
                </View>
              </View>

              <View style={styles.utilWrap}>
                <View style={[styles.utilTrack, { backgroundColor: colors.surfaceMuted }]}>
                  <View
                    style={[
                      styles.utilFill,
                      { width: `${utilNum}%`, backgroundColor: utilColor },
                    ]}
                  />
                </View>
                <View style={styles.utilFooter}>
                  <Text style={[styles.utilText, { color: utilColor }]}>
                    {utilNum.toFixed(0)}% utilizado
                  </Text>
                  <Text style={[styles.utilText, { color: colors.textMuted }]}>
                    Límite: {formatCurrency(card.creditLimit, card.currency)}
                  </Text>
                </View>
              </View>

              {/* Cycle Cut-off & Payment Due Pills */}
              <View
                style={[
                  styles.cycleStrip,
                  { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                ]}
              >
                <View style={styles.cycleItem}>
                  <Text style={[styles.microLabel, { color: colors.textMuted }]}>
                    Fecha de corte
                  </Text>
                  <Text style={[styles.cycleDate, { color: colors.textPrimary }]}>
                    {formatSpanishDate(card.cycleCutOffDate)} (día {card.cutOffDay})
                  </Text>
                </View>
                <View style={[styles.cycleDivider, { backgroundColor: colors.border }]} />
                <View style={styles.cycleItem}>
                  <Text style={[styles.microLabel, { color: colors.textMuted }]}>
                    Límite de pago
                  </Text>
                  <Text style={[styles.cycleDate, { color: colors.textPrimary }]}>
                    {formatSpanishDate(card.paymentDueDate)} (día {card.paymentDueDay})
                  </Text>
                </View>
              </View>

              {/* Cycle Breakdown: No-Interest vs Minimum */}
              <View style={styles.breakdownGrid}>
                <View
                  style={[
                    styles.breakdownBox,
                    { backgroundColor: colors.riskLowBg, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.microLabel, { color: colors.riskLow }]}>
                    Pago de contado
                  </Text>
                  <Text style={[styles.breakdownStrong, { color: colors.riskLow }]}>
                    {formatCurrency(card.noInterestPayment, card.currency)}
                  </Text>
                  <Text style={[styles.breakdownHint, { color: colors.textSecondary }]}>
                    Sin intereses
                  </Text>
                </View>

                <View
                  style={[
                    styles.breakdownBox,
                    { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                  ]}
                >
                  <Text style={[styles.microLabel, { color: colors.textSecondary }]}>
                    Pago mínimo
                  </Text>
                  <Text style={[styles.breakdownStrong, { color: colors.textPrimary }]}>
                    {formatCurrency(card.minimumPayment, card.currency)}
                  </Text>
                  <Text style={[styles.breakdownHint, { color: colors.textMuted }]}>
                    Ciclo: {formatCurrency(card.currentCyclePurchases, card.currency)}
                  </Text>
                </View>
              </View>

              {/* Active Installment Plans (Tasa 0 / Cuotas) */}
              {card.activeInstallmentPlans.length > 0 ? (
                <View style={[styles.plansSection, { borderTopColor: colors.border }]}>
                  <Text style={[styles.plansTitle, { color: colors.textSecondary }]}>
                    Cuotas activas ({card.activeInstallmentPlans.length}) • Este mes:{' '}
                    {formatCurrency(card.monthlyInstallmentsDue, card.currency)}
                  </Text>
                  {card.activeInstallmentPlans.map((plan) => {
                    const isZeroRate = Number(plan.interestRate) === 0;
                    return (
                      <View
                        key={plan.id}
                        style={[
                          styles.planRow,
                          { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                        ]}
                      >
                        <View style={styles.planLeft}>
                          <Text
                            style={[styles.planDesc, { color: colors.textPrimary }]}
                            numberOfLines={1}
                          >
                            {plan.description}
                          </Text>
                          <View style={styles.planMetaRow}>
                            <Text style={[styles.planMeta, { color: colors.textMuted }]}>
                              Pagadas {plan.paidInstallments}/{plan.installmentsCount} • Restan{' '}
                              {plan.remainingInstallments}
                            </Text>
                            {isZeroRate ? (
                              <View
                                style={[
                                  styles.zeroRateBadge,
                                  { backgroundColor: colors.accentSoft },
                                ]}
                              >
                                <Text style={[styles.zeroRateText, { color: colors.accent }]}>
                                  Tasa 0%
                                </Text>
                              </View>
                            ) : null}
                          </View>
                        </View>
                        <Text style={[styles.planAmount, { color: colors.textPrimary }]}>
                          {formatCurrency(plan.monthlyInstallmentInCardCurrency, card.currency)}
                          /m
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}

              {/* Pay Card Action */}
              <Pressable
                onPress={() => openPaymentModal(card)}
                style={[styles.payButton, { backgroundColor: colors.accent }]}
                accessibilityRole="button"
              >
                <Ionicons name="checkmark-done-outline" size={18} color={colors.accentText} />
                <Text style={[styles.payButtonText, { color: colors.accentText }]}>
                  Registrar pago de tarjeta
                </Text>
              </Pressable>
            </SurfaceCard>
          );
        })
      )}

      {/* Interactive Pay Card Modal */}
      <Modal
        visible={selectedCard !== null}
        animationType="slide"
        transparent
        onRequestClose={closePaymentModal}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalSheet,
              { backgroundColor: colors.surface, borderColor: colors.border },
            ]}
          >
            <View style={styles.modalHeader}>
              <View style={styles.modalTitleCol}>
                <Text style={[styles.modalTitle, { color: colors.textPrimary }]}>
                  Pagar tarjeta
                </Text>
                <Text style={[styles.modalSubtitle, { color: colors.textSecondary }]}>
                  {selectedCard?.accountName}
                </Text>
              </View>
              <Pressable onPress={closePaymentModal} hitSlop={10} accessibilityRole="button">
                <Ionicons name="close-circle" size={26} color={colors.textMuted} />
              </Pressable>
            </View>

            <ScrollView
              showsVerticalScrollIndicator={false}
              keyboardShouldPersistTaps="handled"
              contentContainerStyle={styles.modalContent}
            >
              {/* Quick Preset Buttons */}
              {selectedCard ? (
                <View style={styles.presetRow}>
                  <Pressable
                    onPress={() =>
                      applyPresetAmount(selectedCard.noInterestPayment, selectedCard.currency)
                    }
                    style={[
                      styles.presetChip,
                      { backgroundColor: colors.riskLowBg, borderColor: colors.riskLow },
                    ]}
                  >
                    <Text style={[styles.presetChipLabel, { color: colors.riskLow }]}>
                      Pago de contado
                    </Text>
                    <Text style={[styles.presetChipAmount, { color: colors.riskLow }]}>
                      {formatCurrency(selectedCard.noInterestPayment, selectedCard.currency)}
                    </Text>
                  </Pressable>

                  <Pressable
                    onPress={() =>
                      applyPresetAmount(selectedCard.minimumPayment, selectedCard.currency)
                    }
                    style={[
                      styles.presetChip,
                      { backgroundColor: colors.surfaceMuted, borderColor: colors.border },
                    ]}
                  >
                    <Text style={[styles.presetChipLabel, { color: colors.textSecondary }]}>
                      Pago mínimo
                    </Text>
                    <Text style={[styles.presetChipAmount, { color: colors.textPrimary }]}>
                      {formatCurrency(selectedCard.minimumPayment, selectedCard.currency)}
                    </Text>
                  </Pressable>
                </View>
              ) : null}

              {/* Currency Selector */}
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Moneda del pago
                </Text>
                <SegmentedControl
                  options={CURRENCY_OPTIONS}
                  value={payCurrency}
                  onChange={setPayCurrency}
                />
              </View>

              {/* Amount Input */}
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Monto a abonar ({currencySymbol(payCurrency)})
                </Text>
                <TextInput
                  value={payAmount}
                  onChangeText={(txt) => {
                    setPayAmount(txt);
                    setPayError(null);
                  }}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={colors.textMuted}
                  style={[
                    styles.amountInput,
                    {
                      backgroundColor: colors.surfaceMuted,
                      borderColor: colors.border,
                      color: colors.textPrimary,
                    },
                  ]}
                />
              </View>

              {/* Source Account Picker */}
              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Cuenta origen (débito / efectivo)
                </Text>
                <View style={styles.sourceList}>
                  {liquidAccounts.map((acc) => {
                    const selected = acc.id === sourceAccountId;
                    return (
                      <Pressable
                        key={acc.id}
                        onPress={() => {
                          if (Platform.OS !== 'web') void Haptics.selectionAsync();
                          setSourceAccountId(acc.id);
                          setPayError(null);
                        }}
                        style={[
                          styles.sourceRow,
                          {
                            backgroundColor: selected ? colors.accentSoft : colors.surfaceMuted,
                            borderColor: selected ? colors.accent : colors.border,
                          },
                        ]}
                      >
                        <View style={styles.sourceInfo}>
                          <Text style={[styles.sourceName, { color: colors.textPrimary }]}>
                            {acc.name}
                          </Text>
                          <Text style={[styles.sourceBalance, { color: colors.textSecondary }]}>
                            Disponible: {formatCurrency(acc.balance, acc.currency)}
                          </Text>
                        </View>
                        <Ionicons
                          name={selected ? 'radio-button-on' : 'radio-button-off'}
                          size={20}
                          color={selected ? colors.accent : colors.textMuted}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              {payError ? (
                <View style={[styles.errorBox, { backgroundColor: colors.riskHighBg }]}>
                  <Ionicons name="alert-circle" size={16} color={colors.riskHigh} />
                  <Text style={[styles.errorText, { color: colors.riskHigh }]}>{payError}</Text>
                </View>
              ) : null}

              <Pressable
                onPress={() => void handleConfirmPayment()}
                disabled={payMutation.isPending}
                style={[
                  styles.confirmButton,
                  { backgroundColor: colors.accent, opacity: payMutation.isPending ? 0.6 : 1 },
                ]}
              >
                {payMutation.isPending ? (
                  <ActivityIndicator size="small" color={colors.accentText} />
                ) : (
                  <Text style={[styles.confirmButtonText, { color: colors.accentText }]}>
                    Confirmar pago y liberar crédito
                  </Text>
                )}
              </Pressable>
            </ScrollView>
          </View>
        </View>
      </Modal>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  header: {
    gap: 4,
  },
  title: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  subtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  summaryRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  summaryCol: {
    gap: 4,
    flex: 1,
  },
  summaryLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  summaryValue: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  countPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  countPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  feedbackBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  feedbackText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
  },
  loadingWrap: {
    paddingVertical: 40,
    alignItems: 'center',
    gap: spacing.sm,
  },
  loadingText: {
    fontSize: 14,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: spacing.sm,
  },
  cardTitleWrap: {
    flex: 1,
    gap: 2,
  },
  institutionRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  institutionTag: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  cardName: {
    fontSize: 17,
    fontWeight: '700',
  },
  dueBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  dueBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  balanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginTop: 4,
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  balanceAmount: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.4,
    marginTop: 2,
  },
  availableRight: {
    alignItems: 'flex-end',
  },
  availableAmount: {
    fontSize: 16,
    fontWeight: '700',
    marginTop: 2,
  },
  utilWrap: {
    gap: 6,
  },
  utilTrack: {
    height: 8,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  utilFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  utilFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  utilText: {
    fontSize: 12,
    fontWeight: '600',
  },
  cycleStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    gap: spacing.sm,
  },
  cycleItem: {
    flex: 1,
    gap: 2,
  },
  cycleDivider: {
    width: 1,
    height: 28,
  },
  cycleDate: {
    fontSize: 12,
    fontWeight: '700',
  },
  breakdownGrid: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  breakdownBox: {
    flex: 1,
    borderRadius: radii.md,
    borderWidth: 1,
    padding: spacing.sm,
    gap: 3,
  },
  breakdownStrong: {
    fontSize: 16,
    fontWeight: '800',
  },
  breakdownHint: {
    fontSize: 11,
  },
  plansSection: {
    borderTopWidth: 1,
    paddingTop: spacing.sm,
    gap: 8,
  },
  plansTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  planRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: spacing.sm,
    padding: spacing.sm,
    borderRadius: radii.sm,
    borderWidth: 1,
  },
  planLeft: {
    flex: 1,
    gap: 3,
  },
  planDesc: {
    fontSize: 13,
    fontWeight: '700',
  },
  planMetaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  planMeta: {
    fontSize: 11,
  },
  zeroRateBadge: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  zeroRateText: {
    fontSize: 10,
    fontWeight: '700',
  },
  planAmount: {
    fontSize: 13,
    fontWeight: '800',
  },
  payButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 13,
    borderRadius: radii.md,
    marginTop: 4,
  },
  payButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    borderTopLeftRadius: radii.lg,
    borderTopRightRadius: radii.lg,
    borderTopWidth: 1,
    maxHeight: '88%',
    padding: spacing.lg,
    gap: spacing.md,
  },
  modalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  modalTitleCol: {
    gap: 2,
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 13,
  },
  modalContent: {
    gap: spacing.md,
    paddingBottom: 20,
  },
  presetRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  presetChip: {
    flex: 1,
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
    gap: 2,
  },
  presetChipLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  presetChipAmount: {
    fontSize: 15,
    fontWeight: '800',
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  amountInput: {
    borderRadius: radii.md,
    borderWidth: 1,
    paddingHorizontal: spacing.md,
    paddingVertical: 14,
    fontSize: 22,
    fontWeight: '800',
  },
  sourceList: {
    gap: 8,
  },
  sourceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: spacing.sm,
    borderRadius: radii.md,
    borderWidth: 1,
  },
  sourceInfo: {
    gap: 2,
    flex: 1,
  },
  sourceName: {
    fontSize: 14,
    fontWeight: '700',
  },
  sourceBalance: {
    fontSize: 12,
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
  confirmButton: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 15,
    borderRadius: radii.md,
  },
  confirmButtonText: {
    fontSize: 15,
    fontWeight: '800',
  },
});
