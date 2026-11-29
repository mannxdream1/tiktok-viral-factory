import { useEffect, useRef } from 'react';
import { AppState, Platform } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import * as Notifications from 'expo-notifications';
import { router } from 'expo-router';
import { app, appLockEnabled, markRead, setLocked, setOnline, showToast, syncNow, useApp } from '../state/app';
import { getMockServer, IS_MOCK } from '../state/mock';
import { hrefFor, pushSupported, type PushData } from './push';

const SYNC_INTERVAL_MS = 60_000;
let lastActivity = Date.now();

/** Call from a touch handler at the root so inactivity is measured from real use. */
export function noteActivity() {
  lastActivity = Date.now();
}

function checkAutoLock() {
  const s = app.get();
  if (!s.serverUrl || s.locked || !appLockEnabled(s) || s.settings.autoLockMinutes <= 0) return;
  if (Date.now() - lastActivity > s.settings.autoLockMinutes * 60_000) setLocked(true);
}

if (pushSupported) {
  // Foreground: no system banner; the app shows its own toast after syncing (see below).
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: false, shouldShowList: true, shouldPlaySound: false, shouldSetBadge: true }),
  });
}

/**
 * Keeps the app in sync: on launch, on reconnect, on push, every 60 s in the foreground,
 * and when coming back to the foreground. Also drives auto-lock and notification taps.
 */
export function useAppRuntime() {
  const paired = useApp((s) => !!s.serverUrl);
  const ready = useApp((s) => s.ready);
  const netOnline = useRef(true);

  // connectivity
  useEffect(() => {
    const unsub = NetInfo.addEventListener((st) => {
      netOnline.current = st.isConnected !== false && st.isInternetReachable !== false;
      setOnline(netOnline.current && (!IS_MOCK || getMockServer().online));
    });
    return () => unsub();
  }, []);

  // sync loop + auto-lock
  useEffect(() => {
    if (!ready || !paired) return;
    void syncNow();
    let backgroundedAt = 0;
    const tick = setInterval(() => {
      if (AppState.currentState === 'active' || Platform.OS === 'web') {
        checkAutoLock();
        if (!app.get().locked) void syncNow();
      }
    }, SYNC_INTERVAL_MS);
    const lockTick = setInterval(checkAutoLock, 15_000);
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'background' || st === 'inactive') {
        backgroundedAt = Date.now();
      } else if (st === 'active') {
        if (backgroundedAt) lastActivity = Math.min(lastActivity, backgroundedAt);
        checkAutoLock();
        void syncNow();
      }
    });
    return () => {
      clearInterval(tick);
      clearInterval(lockTick);
      sub.remove();
    };
  }, [ready, paired]);

  // push: foreground toast + tap deep link
  useEffect(() => {
    if (!pushSupported || !ready || !paired) return;
    const received = Notifications.addNotificationReceivedListener(async (n) => {
      const data = (n.request.content.data ?? {}) as PushData;
      await syncNow();
      const ev = app.get().cache.events.find((e) => e.id === data.eventId);
      if (ev?.severity === 'update' && !app.get().settings.notifyUpdates) return;
      showToast({
        title: n.request.content.title ?? 'New activity',
        body: n.request.content.body ?? undefined,
        tone: ev?.severity === 'urgent' || !ev ? 'urgent' : 'info',
        href: hrefFor(data) ?? undefined,
      });
    });
    const open = (resp: Notifications.NotificationResponse | null) => {
      if (!resp) return;
      const data = (resp.notification.request.content.data ?? {}) as PushData;
      if (data.eventId) markRead([data.eventId]);
      const href = hrefFor(data);
      void syncNow();
      if (href) router.push(href as never);
    };
    open(Notifications.getLastNotificationResponse());
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    return () => {
      received.remove();
      tapped.remove();
    };
  }, [ready, paired]);
}
