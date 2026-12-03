import { useColorScheme } from 'react-native';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  surfaceMuted: string;
  border: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  riskLow: string;
  riskLowBg: string;
  riskMedium: string;
  riskMediumBg: string;
  riskHigh: string;
  riskHighBg: string;
  chartBaseline: string;
  tabBar: string;
}

export const lightColors: ThemeColors = {
  background: '#F8FAFC',
  surface: '#FFFFFF',
  surfaceElevated: '#FFFFFF',
  surfaceMuted: '#F1F5F9',
  border: '#E2E8F0',
  textPrimary: '#0F172A',
  textSecondary: '#475569',
  textMuted: '#94A3B8',
  accent: '#0D9488',
  accentSoft: '#CCFBF1',
  accentText: '#FFFFFF',
  riskLow: '#059669',
  riskLowBg: '#ECFDF5',
  riskMedium: '#D97706',
  riskMediumBg: '#FFFBEB',
  riskHigh: '#DC2626',
  riskHighBg: '#FEF2F2',
  chartBaseline: '#94A3B8',
  tabBar: '#FFFFFF',
};

export const darkColors: ThemeColors = {
  background: '#090D16',
  surface: '#111827',
  surfaceElevated: '#162033',
  surfaceMuted: '#1E293B',
  border: '#1F2937',
  textPrimary: '#F8FAFC',
  textSecondary: '#CBD5E1',
  textMuted: '#64748B',
  accent: '#14B8A6',
  accentSoft: '#134E4A',
  accentText: '#042F2E',
  riskLow: '#34D399',
  riskLowBg: '#064E3B',
  riskMedium: '#FBBF24',
  riskMediumBg: '#451A03',
  riskHigh: '#F87171',
  riskHighBg: '#450A0A',
  chartBaseline: '#64748B',
  tabBar: '#0F172A',
};

export const spacing = {
  xs: 6,
  sm: 10,
  md: 16,
  lg: 22,
  xl: 28,
} as const;

export const radii = {
  sm: 10,
  md: 16,
  lg: 22,
  pill: 999,
} as const;

export function useAppTheme(): { colors: ThemeColors; isDark: boolean } {
  const scheme = useColorScheme();
  const isDark = scheme === 'dark';
  return {
    colors: isDark ? darkColors : lightColors,
    isDark,
  };
}
