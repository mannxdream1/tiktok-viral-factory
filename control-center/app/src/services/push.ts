import { Platform } from 'react-native';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { getClient } from '../state/app';

export type PushData = { eventId?: string; refType?: string; refId?: string };

/** Where tapping a notification (or an inbox row) should take the owner. */
export function hrefFor(data: PushData): string | null {
  if (data.refType === 'approval' && data.refId) return `/approval/${encodeURIComponent(data.refId)}`;
  if (data.refType === 'message') return '/chat';
  if (data.eventId) return `/event/${encodeURIComponent(data.eventId)}`;
  return null;
}

export const pushSupported = Platform.OS !== 'web';

export type PushResult = { status: 'registered' } | { status: 'denied' } | { status: 'unsupported'; reason: string } | { status: 'error'; reason: string };

/** Ask permission, get the Expo push token and POST it to /v1/push/register. */
export async function registerForPush(): Promise<PushResult> {
  if (!pushSupported) return { status: 'unsupported', reason: 'Push is not available in the web preview.' };
  if (!Device.isDevice) return { status: 'unsupported', reason: 'Push needs a physical device.' };
  try {
    if (Platform.OS === 'android') {
      await Notifications.setNotificationChannelAsync('urgent', {
        name: 'Urgent: approvals, errors, emergency stop',
        importance: Notifications.AndroidImportance.MAX,
      });
      await Notifications.setNotificationChannelAsync('updates', {
        name: 'Updates',
        importance: Notifications.AndroidImportance.DEFAULT,
      });
    }
    const current = await Notifications.getPermissionsAsync();
    let granted = current.granted;
    if (!granted && current.canAskAgain) granted = (await Notifications.requestPermissionsAsync()).granted;
    if (!granted) return { status: 'denied' };
    const projectId = (Constants.expoConfig?.extra as { eas?: { projectId?: string } } | undefined)?.eas?.projectId;
    if (!projectId || projectId.startsWith('REPLACE')) {
      return { status: 'unsupported', reason: 'Set extra.eas.projectId (run `eas init`) to enable push.' };
    }
    const token = (await Notifications.getExpoPushTokenAsync({ projectId })).data;
    const client = getClient();
    if (!client) return { status: 'error', reason: 'Not paired' };
    await client.registerPush(token, Platform.OS === 'ios' ? 'ios' : 'android');
    return { status: 'registered' };
  } catch (e) {
    return { status: 'error', reason: e instanceof Error ? e.message : 'Push registration failed' };
  }
}
