import { StyleSheet, Text, View } from 'react-native';
import type { BudgetCategoryProgress } from '../../services/demo-data.store';
import { radii, spacing, useAppTheme } from '../../theme/theme';
import { formatCurrency } from '../../utils/formatters';
import { SurfaceCard } from '../ui/SurfaceCard';

interface BudgetProgressListProps {
  categories: BudgetCategoryProgress[];
  overallConsumedPercentage: string;
}

export function BudgetProgressCard({
  categories,
  overallConsumedPercentage,
}: BudgetProgressListProps) {
  const { colors } = useAppTheme();

  if (categories.length === 0) {
    return null;
  }

  return (
    <SurfaceCard delayMs={60}>
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>Presupuestos del mes</Text>
        <View style={[styles.summaryBadge, { backgroundColor: colors.surfaceMuted }]}>
          <Text style={[styles.summaryText, { color: colors.textSecondary }]}>
            {overallConsumedPercentage}% consumido
          </Text>
        </View>
      </View>

      <View style={styles.list}>
        {categories.map((cat) => {
          const barColor =
            cat.alertLevel === 'EXCEEDED'
              ? colors.riskHigh
              : cat.alertLevel === 'WARNING'
                ? colors.riskMedium
                : colors.riskLow;

          const clampedPct = Math.min(100, Math.max(0, Number(cat.consumedPercentage) || 0));

          return (
            <View key={cat.categoryId} style={styles.item}>
              <View style={styles.itemTop}>
                <View style={styles.nameRow}>
                  <View style={[styles.colorDot, { backgroundColor: cat.color }]} />
                  <Text style={[styles.catName, { color: colors.textPrimary }]}>{cat.name}</Text>
                </View>
                <Text style={[styles.pctText, { color: barColor }]}>
                  {cat.consumedPercentage}%
                </Text>
              </View>

              <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                <View
                  style={[
                    styles.fill,
                    {
                      width: `${clampedPct}%`,
                      backgroundColor: barColor,
                    },
                  ]}
                />
              </View>

              <View style={styles.itemBottom}>
                <Text style={[styles.subText, { color: colors.textSecondary }]}>
                  Gastado: {formatCurrency(cat.spentAmount, cat.budgetCurrency)}
                </Text>
                <Text style={[styles.subText, { color: colors.textMuted }]}>
                  Meta: {formatCurrency(cat.monthlyBudget, cat.budgetCurrency)}
                </Text>
              </View>
            </View>
          );
        })}
      </View>
    </SurfaceCard>
  );
}

const styles = StyleSheet.create({
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: 8,
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
  },
  summaryBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  summaryText: {
    fontSize: 12,
    fontWeight: '700',
  },
  list: {
    gap: spacing.sm + 4,
    marginTop: 4,
  },
  item: {
    gap: 5,
  },
  itemTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  colorDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  catName: {
    fontSize: 14,
    fontWeight: '600',
  },
  pctText: {
    fontSize: 13,
    fontWeight: '800',
  },
  track: {
    height: 7,
    borderRadius: radii.pill,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    borderRadius: radii.pill,
  },
  itemBottom: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  subText: {
    fontSize: 12,
  },
});
