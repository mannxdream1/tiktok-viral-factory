import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';

/** Tactile confirmation for decisions and the emergency stop (no-op on web). */
export function hapticSuccess() {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => undefined);
}
export function hapticWarning() {
  if (Platform.OS !== 'web') void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning).catch(() => undefined);
}
