import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { create } from 'zustand';
import type { Currency } from '../utils/formatters';

export interface AuthUser {
  id: string;
  email: string;
  fullName: string;
  preferredCurrency: Currency;
  baseExchangeRate: string;
}

interface AppState {
  accessToken: string | null;
  refreshToken: string | null;
  user: AuthUser | null;
  displayCurrency: Currency;
  isDemoMode: boolean;
  isHydrated: boolean;
  setSession: (params: {
    user: AuthUser;
    accessToken: string;
    refreshToken: string;
  }) => Promise<void>;
  updateTokens: (accessToken: string, refreshToken: string) => Promise<void>;
  setDisplayCurrency: (currency: Currency) => void;
  enableDemoMode: () => void;
  logout: () => Promise<void>;
  hydrateSession: () => Promise<void>;
}

const STORAGE_KEY = 'trackwise_session_v1';

async function saveRaw(value: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.setItem(STORAGE_KEY, value);
      }
      return;
    }
    await SecureStore.setItemAsync(STORAGE_KEY, value);
  } catch {
    // Ignore storage quota or private browsing errors cleanly
  }
}

async function readRaw(): Promise<string | null> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage !== 'undefined') {
        return globalThis.localStorage.getItem(STORAGE_KEY);
      }
      return null;
    }
    return await SecureStore.getItemAsync(STORAGE_KEY);
  } catch {
    return null;
  }
}

async function clearRaw(): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      if (typeof globalThis.localStorage !== 'undefined') {
        globalThis.localStorage.removeItem(STORAGE_KEY);
      }
      return;
    }
    await SecureStore.deleteItemAsync(STORAGE_KEY);
  } catch {
    // Ignore delete errors
  }
}

export const useAppStore = create<AppState>((set, get) => ({
  accessToken: null,
  refreshToken: null,
  user: null,
  displayCurrency: 'NIO',
  isDemoMode: true,
  isHydrated: false,

  setSession: async ({ user, accessToken, refreshToken }) => {
    await saveRaw(JSON.stringify({ user, accessToken, refreshToken }));
    set({
      user,
      accessToken,
      refreshToken,
      displayCurrency: user.preferredCurrency,
      isDemoMode: false,
      isHydrated: true,
    });
  },

  updateTokens: async (accessToken, refreshToken) => {
    const user = get().user;
    if (user) {
      await saveRaw(JSON.stringify({ user, accessToken, refreshToken }));
    }
    set({ accessToken, refreshToken });
  },

  setDisplayCurrency: (currency) => {
    set({ displayCurrency: currency });
  },

  enableDemoMode: () => {
    set({ isDemoMode: true });
  },

  logout: async () => {
    await clearRaw();
    set({
      accessToken: null,
      refreshToken: null,
      user: null,
      isDemoMode: true,
    });
  },

  hydrateSession: async () => {
    const raw = await readRaw();
    if (!raw) {
      set({ isHydrated: true });
      return;
    }

    try {
      const parsed = JSON.parse(raw) as {
        user?: AuthUser;
        accessToken?: string;
        refreshToken?: string;
      };
      if (parsed.user && parsed.accessToken && parsed.refreshToken) {
        set({
          user: parsed.user,
          accessToken: parsed.accessToken,
          refreshToken: parsed.refreshToken,
          displayCurrency: parsed.user.preferredCurrency,
          isDemoMode: false,
          isHydrated: true,
        });
        return;
      }
    } catch {
      await clearRaw();
    }
    set({ isHydrated: true });
  },
}));
