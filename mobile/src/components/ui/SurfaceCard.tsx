import type { ReactNode } from 'react';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { radii, spacing, useAppTheme } from '../../theme/theme';

interface SurfaceCardProps {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  delayMs?: number;
}

export function SurfaceCard({ children, style, delayMs = 0 }: SurfaceCardProps) {
  const { colors } = useAppTheme();

  return (
    <Animated.View
      entering={FadeInDown.duration(320).delay(delayMs).springify().damping(18)}
      style={[
        styles.card,
        {
          backgroundColor: colors.surface,
          borderColor: colors.border,
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: radii.lg,
    borderWidth: 1,
    padding: spacing.md,
    gap: spacing.sm,
  },
});
