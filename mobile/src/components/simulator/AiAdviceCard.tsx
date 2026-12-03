import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import type { PurchaseAiAdviceResponse } from '../../services/finance-api';
import { radii, spacing, useAppTheme } from '../../theme/theme';
import { SurfaceCard } from '../ui/SurfaceCard';

interface AiAdviceCardProps {
  adviceResponse: PurchaseAiAdviceResponse;
}

const VERDICT_META: Record<
  PurchaseAiAdviceResponse['advice']['verdict'],
  { label: string; icon: keyof typeof Ionicons.glyphMap; tone: 'low' | 'medium' | 'high' }
> = {
  BUY_NOW_CASH: { label: 'Pagar de contado', icon: 'checkmark-circle', tone: 'low' },
  USE_INSTALLMENTS: { label: 'Diferir en cuotas', icon: 'calendar', tone: 'medium' },
  WAIT_NEXT_PAYCHECK: { label: 'Esperar próxima quincena', icon: 'time', tone: 'medium' },
  AVOID_FOR_NOW: { label: 'Posponer compra', icon: 'alert-circle', tone: 'high' },
};

export function AiAdviceCard({ adviceResponse }: AiAdviceCardProps) {
  const { colors } = useAppTheme();
  const { advice } = adviceResponse;
  const meta = VERDICT_META[advice.verdict];

  const toneColor =
    meta.tone === 'low'
      ? colors.riskLow
      : meta.tone === 'medium'
        ? colors.riskMedium
        : colors.riskHigh;
  const toneBg =
    meta.tone === 'low'
      ? colors.riskLowBg
      : meta.tone === 'medium'
        ? colors.riskMediumBg
        : colors.riskHighBg;

  return (
    <SurfaceCard style={{ borderColor: colors.accent }}>
      <View style={styles.topRow}>
        <View style={[styles.aiPill, { backgroundColor: colors.accentSoft }]}>
          <Ionicons name="sparkles" size={14} color={colors.accent} />
          <Text style={[styles.aiPillText, { color: colors.accent }]}>Consejo IA</Text>
        </View>
        <View style={[styles.verdictPill, { backgroundColor: toneBg }]}>
          <Ionicons name={meta.icon} size={14} color={toneColor} />
          <Text style={[styles.verdictText, { color: toneColor }]}>{meta.label}</Text>
        </View>
      </View>

      <Text style={[styles.headline, { color: colors.textPrimary }]}>{advice.headline}</Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>
        {advice.empatheticAnalysis}
      </Text>

      <View style={[styles.recommendationBox, { backgroundColor: colors.surfaceMuted }]}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>
          Recomendación concreta
        </Text>
        <Text style={[styles.body, { color: colors.textPrimary }]}>
          {advice.recommendedOption}
        </Text>
      </View>

      <View style={styles.listGroup}>
        <Text style={[styles.sectionTitle, { color: colors.riskLow }]}>A favor</Text>
        {advice.pros.map((item, idx) => (
          <Text key={idx} style={[styles.listItem, { color: colors.textSecondary }]}>
            ✓ {item}
          </Text>
        ))}
      </View>

      <View style={styles.listGroup}>
        <Text style={[styles.sectionTitle, { color: colors.riskMedium }]}>Puntos a cuidar</Text>
        {advice.risks.map((item, idx) => (
          <Text key={idx} style={[styles.listItem, { color: colors.textSecondary }]}>
            • {item}
          </Text>
        ))}
      </View>

      <View style={styles.listGroup}>
        <Text style={[styles.sectionTitle, { color: colors.textPrimary }]}>Próximos pasos</Text>
        {advice.actionItems.map((item, idx) => (
          <Text key={idx} style={[styles.listItem, { color: colors.textSecondary }]}>
            {idx + 1}. {item}
          </Text>
        ))}
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  topRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  aiPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  aiPillText: {
    fontSize: 12,
    fontWeight: '700',
  },
  verdictPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  verdictText: {
    fontSize: 12,
    fontWeight: '700',
  },
  headline: {
    fontSize: 17,
    fontWeight: '700',
    lineHeight: 23,
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
  },
  recommendationBox: {
    borderRadius: radii.md,
    padding: spacing.sm + 2,
    gap: 4,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  listGroup: {
    gap: 4,
  },
  listItem: {
    fontSize: 13,
    lineHeight: 19,
  },
});
