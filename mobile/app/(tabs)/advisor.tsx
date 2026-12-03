import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { DebtPaycheckTimeline } from '../../src/components/advisor/DebtPaycheckTimeline';
import { ScreenContainer } from '../../src/components/ui/ScreenContainer';
import { SegmentedControl } from '../../src/components/ui/SegmentedControl';
import { SurfaceCard } from '../../src/components/ui/SurfaceCard';
import { type DebtStrategy, useDebtPlanQuery } from '../../src/services/finance-api';
import { radii, spacing, useAppTheme } from '../../src/theme/theme';
import {
  currencySymbol,
  formatCurrency,
  formatFullMonthYear,
} from '../../src/utils/formatters';

export default function AiDebtAdvisorScreen() {
  const { colors } = useAppTheme();
  const [selectedStrategy, setSelectedStrategy] = useState<DebtStrategy>('AVALANCHE');
  const [extraDraft, setExtraDraft] = useState('');
  const [appliedSurplusOverride, setAppliedSurplusOverride] = useState<string | undefined>(
    undefined,
  );

  const { data, isLoading, isError, error, refetch, isFetching } =
    useDebtPlanQuery(appliedSurplusOverride);

  const activeSchedule =
    selectedStrategy === 'AVALANCHE' ? data?.avalanche : data?.snowball;

  const lastMonthKey =
    activeSchedule && activeSchedule.monthlySchedule.length > 0
      ? activeSchedule.monthlySchedule[activeSchedule.monthlySchedule.length - 1]?.month
      : null;

  const debtFreeDateText =
    activeSchedule && activeSchedule.monthsToDebtFree > 0 && lastMonthKey
      ? formatFullMonthYear(lastMonthKey)
      : 'Libre de deudas';

  const handleApplySurplus = () => {
    const cleaned = extraDraft.replace(/,/g, '').trim();
    if (!cleaned) {
      setAppliedSurplusOverride(undefined);
      return;
    }
    const parsed = Number(cleaned);
    if (Number.isFinite(parsed) && parsed >= 0) {
      if (Platform.OS !== 'web') {
        void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }
      setAppliedSurplusOverride(parsed.toFixed(2));
    }
  };

  return (
    <ScreenContainer>
      <View style={styles.header}>
        <Text style={[styles.eyebrow, { color: colors.accent }]}>ASESOR FINANCIERO IA</Text>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Plan de salida de deudas</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Compara Avalancha y Bola de Nieve con abonos exactos en cada fecha de pago de salario.
        </Text>
      </View>

      {isLoading ? (
        <SurfaceCard>
          <View style={styles.loadingBox}>
            <ActivityIndicator color={colors.accent} size="large" />
            <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
              Calculando estrategias y consultando al asesor IA...
            </Text>
          </View>
        </SurfaceCard>
      ) : isError || !data || !activeSchedule ? (
        <SurfaceCard>
          <Text style={[styles.errorTitle, { color: colors.riskHigh }]}>
            No se pudo cargar tu plan de deudas
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {error instanceof Error ? error.message : 'Verifica la conexión con el backend.'}
          </Text>
          <Pressable
            onPress={() => void refetch()}
            style={[styles.retryBtn, { backgroundColor: colors.accent }]}
          >
            <Text style={[styles.retryBtnText, { color: colors.accentText }]}>Reintentar</Text>
          </Pressable>
        </SurfaceCard>
      ) : (
        <>
          {/* Interactive Strategy Tabs */}
          <SegmentedControl
            value={selectedStrategy}
            onChange={setSelectedStrategy}
            options={[
              {
                value: 'AVALANCHE',
                label: 'Avalancha',
                subtitle: 'Menor interés total',
              },
              {
                value: 'SNOWBALL',
                label: 'Bola de Nieve',
                subtitle: 'Victorias rápidas',
              },
            ]}
          />

          {/* Debt-Free Target Date Hero Card */}
          <SurfaceCard style={{ borderColor: colors.accent }}>
            <View style={styles.heroTop}>
              <View style={styles.heroDateBlock}>
                <Text style={[styles.heroLabel, { color: colors.textSecondary }]}>
                  Fecha estimada libre de deudas
                </Text>
                <Text style={[styles.heroDate, { color: colors.textPrimary }]}>
                  {debtFreeDateText}
                </Text>
                <Text style={[styles.heroMonths, { color: colors.accent }]}>
                  {activeSchedule.monthsToDebtFree > 0
                    ? `${activeSchedule.monthsToDebtFree} ${
                        activeSchedule.monthsToDebtFree === 1 ? 'mes' : 'meses'
                      } siguiendo ${selectedStrategy === 'AVALANCHE' ? 'Avalancha' : 'Bola de Nieve'}`
                    : 'Sin saldos de tarjeta pendientes'}
                </Text>
              </View>
              <View style={[styles.trophyBox, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="flag" size={24} color={colors.accent} />
              </View>
            </View>

            <View style={[styles.statsRow, { borderTopColor: colors.border }]}>
              <View style={styles.statCell}>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>Interés total</Text>
                <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                  {formatCurrency(activeSchedule.totalInterestPaid, data.currency)}
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>
                  Ahorro Avalancha
                </Text>
                <Text style={[styles.statValue, { color: colors.riskLow }]}>
                  {formatCurrency(data.comparison.interestSavedByAvalanche, data.currency)}
                </Text>
              </View>
              <View style={styles.statCell}>
                <Text style={[styles.statLabel, { color: colors.textMuted }]}>1ª tarjeta libre</Text>
                <Text style={[styles.statValue, { color: colors.textPrimary }]}>
                  {activeSchedule.firstDebtClearedMonth
                    ? `Mes ${activeSchedule.firstDebtClearedMonth}`
                    : '—'}
                </Text>
              </View>
            </View>
          </SurfaceCard>

          {/* Optional Extra Monthly Surplus Control */}
          <SurfaceCard delayMs={40}>
            <Text style={[styles.cardHeading, { color: colors.textPrimary }]}>
              Excedente mensual destinado a deudas
            </Text>
            <View style={styles.surplusRow}>
              <View
                style={[
                  styles.surplusInputWrap,
                  {
                    backgroundColor: colors.surfaceMuted,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.surplusPrefix, { color: colors.accent }]}>
                  {currencySymbol(data.currency)}
                </Text>
                <TextInput
                  value={extraDraft}
                  onChangeText={setExtraDraft}
                  keyboardType="decimal-pad"
                  placeholder={data.monthlySurplus}
                  placeholderTextColor={colors.textMuted}
                  style={[styles.surplusInput, { color: colors.textPrimary }]}
                />
              </View>
              <Pressable
                onPress={handleApplySurplus}
                disabled={isFetching}
                style={[styles.applyBtn, { backgroundColor: colors.accent }]}
              >
                {isFetching ? (
                  <ActivityIndicator size="small" color={colors.accentText} />
                ) : (
                  <Text style={[styles.applyBtnText, { color: colors.accentText }]}>
                    Recalcular
                  </Text>
                )}
              </Pressable>
            </View>
          </SurfaceCard>

          {/* AI Financial Advisor Guidance */}
          <SurfaceCard delayMs={80}>
            <View style={styles.aiHeader}>
              <View style={[styles.aiBadge, { backgroundColor: colors.accentSoft }]}>
                <Ionicons name="sparkles" size={14} color={colors.accent} />
                <Text style={[styles.aiBadgeText, { color: colors.accent }]}>
                  Recomendación del Asesor IA
                </Text>
              </View>
            </View>
            <Text style={[styles.aiHeadline, { color: colors.textPrimary }]}>
              {data.aiAdvice.headline}
            </Text>
            <Text style={[styles.aiBody, { color: colors.textSecondary }]}>
              {data.aiAdvice.empatheticGuidance}
            </Text>

            {data.aiAdvice.prioritySteps.length > 0 ? (
              <View style={styles.priorityList}>
                {data.aiAdvice.prioritySteps.map((step, index) => (
                  <View
                    key={`${step.debtAlias}-${index}`}
                    style={[styles.priorityRow, { backgroundColor: colors.surfaceMuted }]}
                  >
                    <View style={[styles.orderCircle, { backgroundColor: colors.accent }]}>
                      <Text style={[styles.orderText, { color: colors.accentText }]}>
                        {index + 1}
                      </Text>
                    </View>
                    <View style={styles.priorityContent}>
                      <Text style={[styles.priorityName, { color: colors.textPrimary }]}>
                        {step.accountName ?? step.debtAlias}
                      </Text>
                      <Text style={[styles.priorityRationale, { color: colors.textSecondary }]}>
                        {step.rationale}
                      </Text>
                    </View>
                  </View>
                ))}
              </View>
            ) : null}
          </SurfaceCard>

          {/* Chronological Salary-Aligned Paycheck Schedule */}
          <View style={styles.timelineSection}>
            <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
              Calendario de pagos por fecha de salario
            </Text>
            <Text style={[styles.sectionCaption, { color: colors.textSecondary }]}>
              Mostrando los próximos 6 meses alineados con tus fechas de ingreso.
            </Text>
            <DebtPaycheckTimeline
              schedule={activeSchedule}
              currency={data.currency}
              maxMonthsPreview={6}
            />
          </View>
        </>
      )}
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
  loadingBox: {
    alignItems: 'center',
    paddingVertical: 24,
    gap: 12,
  },
  errorTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  retryBtn: {
    alignSelf: 'flex-start',
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: radii.md,
    marginTop: 6,
  },
  retryBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 12,
  },
  heroDateBlock: {
    flex: 1,
    gap: 2,
  },
  heroLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  heroDate: {
    fontSize: 24,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  heroMonths: {
    fontSize: 13,
    fontWeight: '700',
  },
  trophyBox: {
    width: 48,
    height: 48,
    borderRadius: radii.md,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    paddingTop: spacing.sm + 2,
    marginTop: 4,
    gap: 8,
  },
  statCell: {
    flex: 1,
    gap: 2,
  },
  statLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  statValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  cardHeading: {
    fontSize: 14,
    fontWeight: '700',
  },
  surplusRow: {
    flexDirection: 'row',
    gap: 10,
    alignItems: 'center',
  },
  surplusInputWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: radii.md,
    paddingHorizontal: 12,
    gap: 6,
  },
  surplusPrefix: {
    fontSize: 16,
    fontWeight: '800',
  },
  surplusInput: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    paddingVertical: 10,
  },
  applyBtn: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.md,
  },
  applyBtnText: {
    fontSize: 14,
    fontWeight: '700',
  },
  aiHeader: {
    flexDirection: 'row',
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  aiBadgeText: {
    fontSize: 12,
    fontWeight: '700',
  },
  aiHeadline: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  aiBody: {
    fontSize: 14,
    lineHeight: 20,
  },
  priorityList: {
    gap: 8,
    marginTop: 4,
  },
  priorityRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: 10,
    borderRadius: radii.md,
  },
  orderCircle: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  orderText: {
    fontSize: 12,
    fontWeight: '800',
  },
  priorityContent: {
    flex: 1,
    gap: 2,
  },
  priorityName: {
    fontSize: 14,
    fontWeight: '700',
  },
  priorityRationale: {
    fontSize: 13,
    lineHeight: 18,
  },
  timelineSection: {
    gap: 6,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 17,
    fontWeight: '800',
  },
  sectionCaption: {
    fontSize: 13,
    marginBottom: 4,
  },
});
