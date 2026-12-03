import { StyleSheet, Text, View } from 'react-native';
import type { DebtStrategySchedule } from '../../services/finance-api';
import { radii, spacing, useAppTheme } from '../../theme/theme';
import {
  type Currency,
  formatCurrency,
  formatFullMonthYear,
  formatSpanishDate,
} from '../../utils/formatters';
import { SurfaceCard } from '../ui/SurfaceCard';

interface DebtPaycheckTimelineProps {
  schedule: DebtStrategySchedule;
  currency: Currency;
  maxMonthsPreview?: number;
}

interface GroupedPaycheckEntry {
  date: string;
  monthLabel: string;
  totalAmount: number;
  items: Array<{
    accountId: string;
    accountName: string;
    amount: string;
    isTargetPriority: boolean;
  }>;
}

function buildChronologicalPaychecks(
  schedule: DebtStrategySchedule,
  maxMonthsPreview: number,
): GroupedPaycheckEntry[] {
  const byDate = new Map<string, GroupedPaycheckEntry>();
  const slice = schedule.monthlySchedule.slice(0, maxMonthsPreview);

  for (const monthEntry of slice) {
    const monthLabel = formatFullMonthYear(monthEntry.month);
    for (const debtPay of monthEntry.debtPayments) {
      for (const alloc of debtPay.paycheckAllocations) {
        const numAmount = Number(alloc.amount);
        if (numAmount <= 0) continue;

        let group = byDate.get(alloc.date);
        if (!group) {
          group = {
            date: alloc.date,
            monthLabel,
            totalAmount: 0,
            items: [],
          };
          byDate.set(alloc.date, group);
        }

        group.totalAmount += numAmount;
        group.items.push({
          accountId: debtPay.accountId,
          accountName: debtPay.accountName,
          amount: alloc.amount,
          isTargetPriority: debtPay.isTargetPriority,
        });
      }
    }
  }

  return Array.from(byDate.values()).sort((a, b) => a.date.localeCompare(b.date));
}

export function DebtPaycheckTimeline({
  schedule,
  currency,
  maxMonthsPreview = 6,
}: DebtPaycheckTimelineProps) {
  const { colors } = useAppTheme();
  const paychecks = buildChronologicalPaychecks(schedule, maxMonthsPreview);

  if (paychecks.length === 0) {
    return (
      <SurfaceCard>
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>
          Sin pagos pendientes
        </Text>
        <Text style={[styles.emptySubtitle, { color: colors.textSecondary }]}>
          Actualmente no tienes saldos de tarjetas de crédito activos para programar abonos.
        </Text>
      </SurfaceCard>
    );
  }

  return (
    <View style={styles.list}>
      {paychecks.map((entry, idx) => (
        <SurfaceCard key={entry.date} delayMs={Math.min(idx * 40, 240)}>
          <View style={styles.dateHeader}>
            <View>
              <Text style={[styles.dateTitle, { color: colors.textPrimary }]}>
                {formatSpanishDate(entry.date)}
              </Text>
              <Text style={[styles.dateSubtitle, { color: colors.textMuted }]}>
                Fecha de salario • {entry.monthLabel}
              </Text>
            </View>
            <View style={[styles.totalPill, { backgroundColor: colors.surfaceMuted }]}>
              <Text style={[styles.totalLabel, { color: colors.textSecondary }]}>Total</Text>
              <Text style={[styles.totalAmount, { color: colors.textPrimary }]}>
                {formatCurrency(entry.totalAmount, currency)}
              </Text>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.border }]} />

          {entry.items.map((item) => (
            <View key={`${entry.date}-${item.accountId}`} style={styles.debtRow}>
              <View style={styles.debtLeft}>
                <Text style={[styles.debtName, { color: colors.textPrimary }]}>
                  {item.accountName}
                </Text>
                {item.isTargetPriority ? (
                  <View style={[styles.priorityBadge, { backgroundColor: colors.accentSoft }]}>
                    <Text style={[styles.priorityText, { color: colors.accent }]}>
                      Foco Principal
                    </Text>
                  </View>
                ) : (
                  <Text style={[styles.minTag, { color: colors.textMuted }]}>Pago mínimo</Text>
                )}
              </View>
              <Text
                style={[
                  styles.debtAmount,
                  { color: item.isTargetPriority ? colors.accent : colors.textPrimary },
                ]}
              >
                {formatCurrency(item.amount, currency)}
              </Text>
            </View>
          ))}
        </SurfaceCard>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  list: {
    gap: spacing.sm + 2,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  emptySubtitle: {
    fontSize: 14,
    lineHeight: 20,
  },
  dateHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    gap: spacing.sm,
  },
  dateTitle: {
    fontSize: 15,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  dateSubtitle: {
    fontSize: 12,
    marginTop: 2,
  },
  totalPill: {
    alignItems: 'flex-end',
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: radii.sm,
  },
  totalLabel: {
    fontSize: 10,
    fontWeight: '600',
    textTransform: 'uppercase',
  },
  totalAmount: {
    fontSize: 13,
    fontWeight: '700',
  },
  divider: {
    height: 1,
    width: '100%',
  },
  debtRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 4,
  },
  debtLeft: {
    flex: 1,
    gap: 3,
    paddingRight: 8,
  },
  debtName: {
    fontSize: 14,
    fontWeight: '600',
  },
  priorityBadge: {
    alignSelf: 'flex-start',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: radii.pill,
  },
  priorityText: {
    fontSize: 11,
    fontWeight: '700',
  },
  minTag: {
    fontSize: 11,
  },
  debtAmount: {
    fontSize: 15,
    fontWeight: '700',
  },
});
