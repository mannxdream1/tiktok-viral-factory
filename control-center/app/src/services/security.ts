import { Platform } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';

export interface DeviceAuthInfo {
  hasHardware: boolean;
  enrolled: boolean;
  /** A passcode, PIN or biometric is set up, so the OS can verify the owner. */
  secured: boolean;
}

export async function deviceAuthInfo(): Promise<DeviceAuthInfo> {
  try {
    const [hasHardware, enrolled, level] = await Promise.all([
      LocalAuthentication.hasHardwareAsync(),
      LocalAuthentication.isEnrolledAsync(),
      LocalAuthentication.getEnrolledLevelAsync(),
    ]);
    return { hasHardware, enrolled, secured: level !== LocalAuthentication.SecurityLevel.NONE };
  } catch {
    return { hasHardware: false, enrolled: false, secured: false };
  }
}

export type AuthOutcome = { ok: true; method: 'device' | 'unsecured-device' } | { ok: false; reason: string };

/**
 * Ask the OS to verify the owner: biometrics first, device passcode as fallback.
 * If the device has no lock at all there is nothing to verify against; we return
 * `unsecured-device` so callers can say so plainly (the web preview always lands here).
 */
export async function authenticateOwner(promptMessage: string): Promise<AuthOutcome> {
  const info = await deviceAuthInfo();
  if (!info.secured || Platform.OS === 'web') return { ok: true, method: 'unsecured-device' };
  try {
    const res = await LocalAuthentication.authenticateAsync({
      promptMessage,
      cancelLabel: 'Cancel',
      disableDeviceFallback: false,
      fallbackLabel: 'Use passcode',
    });
    if (res.success) return { ok: true, method: 'device' };
    return { ok: false, reason: 'error' in res ? String(res.error) : 'cancelled' };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : 'failed' };
  }
}
