import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import type { TokenStore } from '../api/client';
import type { AuthTokens } from '../api/types';

const KEY = 'mx.tokens.v1';

/**
 * Tokens live only in the OS keystore (iOS Keychain / Android Keystore) via expo-secure-store,
 * never in AsyncStorage. The web build is a development preview only (mock mode); it keeps
 * tokens in sessionStorage because browsers have no keystore.
 */
export const secureTokenStore: TokenStore = {
  async get() {
    const raw = Platform.OS === 'web' ? webGet() : await SecureStore.getItemAsync(KEY);
    if (!raw) return null;
    try {
      return JSON.parse(raw) as AuthTokens;
    } catch {
      return null;
    }
  },
  async set(t) {
    const raw = JSON.stringify({ accessToken: t.accessToken, refreshToken: t.refreshToken });
    if (Platform.OS === 'web') return webSet(raw);
    await SecureStore.setItemAsync(KEY, raw, { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY });
  },
  async clear() {
    if (Platform.OS === 'web') return webSet(null);
    await SecureStore.deleteItemAsync(KEY);
  },
};

function webGet(): string | null {
  try {
    return globalThis.sessionStorage?.getItem(KEY) ?? null;
  } catch {
    return null;
  }
}
function webSet(v: string | null) {
  try {
    if (v === null) globalThis.sessionStorage?.removeItem(KEY);
    else globalThis.sessionStorage?.setItem(KEY, v);
  } catch {
    /* ignore */
  }
}
