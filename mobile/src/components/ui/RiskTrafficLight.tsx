import { StyleSheet, Text, View } from 'react-native';
import type { SimulationRiskLevel } from '../../services/finance-api';
import { radii, spacing, useAppTheme } from '../../theme/theme';

interface RiskTrafficLightProps {
  level: SimulationRiskLevel;
  committedIncomePercentage: string;
  debtToIncomePercentage: string;
  reasons: string[];
}

export function RiskTrafficLight({
  level,
  committedIncomePercentage,
  debtToIncomePercentage,
  reasons,
}: RiskTrafficLightProps) {
  const { colors } = useAppTheme();

  const config =
    level === 'LOW'
      ? {
          title: 'Viable y saludable',
          badge: 'Riesgo Bajo',
          color: colors.riskLow,
          bg: colors.riskLowBg,
        }
      : level === 'MEDIUM'
        ? {
            title: 'Viable con precaución',
            badge: 'Riesgo Moderado',
            color: colors.riskMedium,
            bg: colors.riskMediumBg,
          }
        : {
            title: 'Alto impacto en tu liquidez',
            badge: 'Riesgo Alto',
            color: colors.riskHigh,
            bg: colors.riskHighBg,
          };

  const committedNum = Math.min(100, Math.max(0, Number(committedIncomePercentage) || 0));

  return (
    <View style={[styles.container, { backgroundColor: config.bg, borderColor: config.color }]}>
      <View style={styles.headerRow}>
        {/* 3-light traffic indicator */}
        <View style={[styles.trafficBox, { backgroundColor: colors.surface, borderColor: colors.border }]}>
          <View
            style={[
              styles.bulb,
              {
                backgroundColor: level === 'HIGH' ? colors.riskHigh : colors.surfaceMuted,
                opacity: level === 'HIGH' ? 1 : 0.45,
              },
            ]}
          />
          <View
            style={[
              styles.bulb,
              {
                backgroundColor: level === 'MEDIUM' ? colors.riskMedium : colors.surfaceMuted,
                opacity: level === 'MEDIUM' ? 1 : 0.45,
              },
            ]}
          />
          <View
            style={[
              styles.bulb,
              {
                backgroundColor: level === 'LOW' ? colors.riskLow : colors.surfaceMuted,
                opacity: level === 'LOW' ? 1 : 0.45,
              },
            ]}
          />
        </View>

        <View style={styles.headerText}>
          <Text style={[styles.badge, { color: config.color }]}>{config.badge}</Text>
          <Text style={[styles.title, { color: colors.textPrimary }]}>{config.title}</Text>
        </View>
      </View>

      {/* Progress bar of committed income */}
      <View style={styles.metricsBlock}>
        <View style={styles.metricRow}>
          <Text style={[styles.metricLabel, { color: colors.textSecondary }]}>
            Ingreso mensual comprometido
          </Text>
          <Text style={[styles.metricValue, { color: config.color }]}>
            {committedIncomePercentage}%
          </Text>
        </View>
        <View style={[styles.barTrack, { backgroundColor: colors.surface }]}>
          <View
            style={[
              styles.barFill,
              {
                width: `${committedNum}%`,
                backgroundColor: config.color,
              },
            ]}
          />
        </View>
        <Text style={[styles.subMetric, { color: colors.textSecondary }]}>
          Nivel de endeudamiento en cuotas (DTI): {debtToIncomePercentage}%
        </Text>
      </View>

      {reasons.map((reason, idx) => (
        <Text key={idx} style={[styles.reasonText, { color: colors.textPrimary }]}>
          • {reason}
        </Text>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
  },
  trafficBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 6,
    paddingHorizontal: 10,
    borderRadius: radii.pill,
    borderWidth: 1,
  },
  bulb: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  headerText: {
    flex: 1,
  },
  badge: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    marginTop: 1,
  },
  metricsBlock: {
    gap: 6,
    marginTop: 2,
  },
  metricRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '500',
  },
  metricValue: {
    fontSize: 15,
    fontWeight: '800',
  },
  barTrack: {
    height: 8,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  barFill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  subMetric: {
    fontSize: 12,
  },
  reasonText: {
    fontSize: 13,
    lineHeight: 19,
  },
});
