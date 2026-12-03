import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, G, Line, Path, Text as SvgText } from 'react-native-svg';
import type { SimulationRiskLevel } from '../../services/finance-api';
import { spacing, useAppTheme } from '../../theme/theme';
import {
  type Currency,
  formatCompactNumber,
  formatShortMonth,
} from '../../utils/formatters';

interface CashflowComparisonChartProps {
  labels: string[];
  baselineSeries: number[];
  simulatedSeries: number[];
  currency: Currency;
  riskLevel: SimulationRiskLevel;
}

export function CashflowComparisonChart({
  labels,
  baselineSeries,
  simulatedSeries,
  currency,
  riskLevel,
}: CashflowComparisonChartProps) {
  const { colors } = useAppTheme();
  const [chartWidth, setChartWidth] = useState(320);

  if (labels.length === 0) {
    return null;
  }

  const height = 190;
  const padLeft = 56;
  const padRight = 16;
  const padTop = 18;
  const padBottom = 30;
  const plotWidth = Math.max(120, chartWidth - padLeft - padRight);
  const plotHeight = height - padTop - padBottom;

  const allValues = [...baselineSeries, ...simulatedSeries, 0];
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const range = maxVal - minVal || 1;

  const xFor = (idx: number) =>
    labels.length === 1
      ? padLeft + plotWidth / 2
      : padLeft + (idx / (labels.length - 1)) * plotWidth;

  const yFor = (val: number) => padTop + plotHeight - ((val - minVal) / range) * plotHeight;

  const toPath = (values: number[]) =>
    values
      .map((val, idx) => `${idx === 0 ? 'M' : 'L'} ${xFor(idx).toFixed(1)} ${yFor(val).toFixed(1)}`)
      .join(' ');

  const simColor =
    riskLevel === 'LOW'
      ? colors.riskLow
      : riskLevel === 'MEDIUM'
        ? colors.riskMedium
        : colors.riskHigh;

  const zeroY = yFor(0);

  return (
    <View
      style={styles.wrapper}
      onLayout={(event) => {
        const measured = Math.floor(event.nativeEvent.layout.width);
        if (measured > 0) setChartWidth(measured);
      }}
    >
      <View style={styles.headerRow}>
        <Text style={[styles.title, { color: colors.textPrimary }]}>
          Flujo proyectado (6 meses)
        </Text>
        <View style={styles.legendRow}>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: colors.chartBaseline }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>Sin compra</Text>
          </View>
          <View style={styles.legendItem}>
            <View style={[styles.legendDot, { backgroundColor: simColor }]} />
            <Text style={[styles.legendText, { color: colors.textSecondary }]}>Con compra</Text>
          </View>
        </View>
      </View>

      <Svg width={chartWidth} height={height}>
        {/* Horizontal guide lines */}
        <Line
          x1={padLeft}
          y1={padTop}
          x2={chartWidth - padRight}
          y2={padTop}
          stroke={colors.border}
          strokeWidth={1}
        />
        <Line
          x1={padLeft}
          y1={padTop + plotHeight / 2}
          x2={chartWidth - padRight}
          y2={padTop + plotHeight / 2}
          stroke={colors.border}
          strokeDasharray="4,4"
          strokeWidth={1}
        />
        <Line
          x1={padLeft}
          y1={zeroY}
          x2={chartWidth - padRight}
          y2={zeroY}
          stroke={minVal < 0 ? colors.riskHigh : colors.border}
          strokeWidth={minVal < 0 ? 1.5 : 1}
        />

        {/* Y axis labels */}
        <SvgText
          x={padLeft - 6}
          y={padTop + 4}
          fontSize={10}
          fill={colors.textMuted}
          textAnchor="end"
        >
          {formatCompactNumber(maxVal, currency)}
        </SvgText>
        <SvgText
          x={padLeft - 6}
          y={padTop + plotHeight / 2 + 4}
          fontSize={10}
          fill={colors.textMuted}
          textAnchor="end"
        >
          {formatCompactNumber((maxVal + minVal) / 2, currency)}
        </SvgText>
        <SvgText
          x={padLeft - 6}
          y={padTop + plotHeight + 4}
          fontSize={10}
          fill={colors.textMuted}
          textAnchor="end"
        >
          {formatCompactNumber(minVal, currency)}
        </SvgText>

        {/* Baseline path (dashed) */}
        <Path
          d={toPath(baselineSeries)}
          fill="none"
          stroke={colors.chartBaseline}
          strokeWidth={2}
          strokeDasharray="6,4"
        />

        {/* Simulated purchase path (solid) */}
        <Path d={toPath(simulatedSeries)} fill="none" stroke={simColor} strokeWidth={3} />

        {/* Data points & X axis month labels */}
        {labels.map((label, idx) => {
          const x = xFor(idx);
          const simVal = simulatedSeries[idx] ?? 0;
          const baseVal = baselineSeries[idx] ?? 0;
          return (
            <G key={label}>
              <Circle cx={x} cy={yFor(baseVal)} r={3} fill={colors.chartBaseline} />
              <Circle cx={x} cy={yFor(simVal)} r={4.5} fill={simColor} />
              <SvgText
                x={x}
                y={height - 8}
                fontSize={11}
                fill={colors.textSecondary}
                textAnchor="middle"
              >
                {formatShortMonth(label)}
              </SvgText>
            </G>
          );
        })}
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    width: '100%',
    gap: spacing.xs,
  },
  headerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    flexWrap: 'wrap',
    gap: 8,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
  },
  legendRow: {
    flexDirection: 'row',
    gap: 12,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendText: {
    fontSize: 12,
    fontWeight: '500',
  },
});
