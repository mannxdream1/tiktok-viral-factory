import { useEffect, useState } from 'react';
import { View } from 'react-native';
import type { Session } from '../api/types';
import { Screen } from '../components/Screen';
import { Button, Card, ConfirmDialog, Row, SectionTitle, Segmented, Text, ToggleRow } from '../components/ui';
import { timeAgo } from '../lib/format';
import { exportHistory } from '../services/exportHistory';
import { pushSupported, registerForPush } from '../services/push';
import { appLockEnabled, getClient, logout, messageForError, setOnline, showToast, syncNow, updateSettings, useApp, type ThemePref } from '../state/app';
import { getMockServer, IS_MOCK } from '../state/mock';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

const LOCK_OPTIONS = [
  { value: '1', label: '1 min' },
  { value: '5', label: '5 min' },
  { value: '15', label: '15 min' },
  { value: '30', label: '30 min' },
  { value: '0', label: 'Never' },
];

export default function Settings() {
  const { c } = useTheme();
  const s = useApp((st) => st);
  const [sessions, setSessions] = useState<Session[] | null>(null);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'logout' } | { kind: 'revoke'; session: Session } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [mockOffline, setMockOffline] = useState(IS_MOCK ? !getMockServer().online : false);

  const loadSessions = async () => {
    try {
      setSessionsError(null);
      setSessions((await getClient()?.sessions()) ?? []);
    } catch (e) {
      setSessionsError(messageForError(e));
    }
  };
  useEffect(() => {
    if (s.online) void loadSessions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [s.online]);

  const lockOn = appLockEnabled(s);

  return (
    <Screen title="Settings" back>
      <SectionTitle>Server</SectionTitle>
      <Card style={{ gap: space.xs }}>
        <Text variant="small" tone="muted">
          Connected to
        </Text>
        <Text selectable style={{ fontWeight: '700' }}>
          {s.serverUrl}
        </Text>
        <Text variant="small" tone="muted">
          Signed in as {s.user?.name ?? s.user?.role ?? 'owner'} · last sync {timeAgo(s.cache.syncedAt)}
        </Text>
        <Text variant="small" tone="muted">
          To use a different server, sign out and pair again.
        </Text>
      </Card>

      <SectionTitle right={<Button label="Refresh" kind="ghost" onPress={() => void loadSessions()} style={{ minHeight: 44 }} />}>Signed-in devices</SectionTitle>
      <Card style={{ gap: space.sm }}>
        {sessionsError ? <Text tone="urgent">{sessionsError}</Text> : null}
        {!sessions && !sessionsError ? <Text tone="muted">{s.online ? 'Loading…' : 'Connect to see your devices.'}</Text> : null}
        {sessions?.map((ses) => (
          <Row key={ses.id} style={{ justifyContent: 'space-between', minHeight: 52 }}>
            <View style={{ flex: 1 }}>
              <Text style={{ fontWeight: '600' }}>
                {ses.deviceName ?? ses.id}
                {ses.current ? ' (this device)' : ''}
              </Text>
              <Text variant="small" tone="muted">
                {ses.platform ?? 'unknown'} · active {timeAgo(ses.lastUsedAt ?? ses.createdAt)}
              </Text>
            </View>
            {!ses.current ? <Button label="Log out" kind="secondary" onPress={() => setConfirm({ kind: 'revoke', session: ses })} style={{ minHeight: 44 }} /> : null}
          </Row>
        ))}
      </Card>

      <SectionTitle>Security</SectionTitle>
      <Card style={{ gap: space.sm }}>
        <ToggleRow
          label="Lock with Face ID / fingerprint"
          hint={s.deviceSecured ? 'Asks to unlock when the app opens and after inactivity.' : 'Set a passcode or biometrics on this device to use app lock.'}
          value={lockOn}
          disabled={!s.deviceSecured}
          onChange={(v) => updateSettings({ appLock: v })}
        />
        <Text variant="small" style={{ fontWeight: '600' }}>
          Auto-lock after inactivity
        </Text>
        <Segmented label="Auto-lock after" value={String(s.settings.autoLockMinutes)} onChange={(v) => updateSettings({ autoLockMinutes: Number(v) })} options={LOCK_OPTIONS} />
      </Card>

      <SectionTitle>Appearance</SectionTitle>
      <Segmented<ThemePref>
        label="Theme"
        value={s.settings.theme}
        onChange={(v) => updateSettings({ theme: v })}
        options={[
          { value: 'system', label: 'System', icon: 'phone-portrait' },
          { value: 'light', label: 'Light', icon: 'sunny' },
          { value: 'dark', label: 'Dark', icon: 'moon' },
        ]}
      />

      <SectionTitle>Notifications</SectionTitle>
      <Card style={{ gap: space.sm }}>
        <ToggleRow label="Urgent" hint="Approvals, errors, emergency stops. Always on." value disabled onChange={() => undefined} />
        <ToggleRow label="Updates" hint="Completed tasks and decisions while the app is open." value={s.settings.notifyUpdates} onChange={(v) => updateSettings({ notifyUpdates: v })} />
        {pushSupported ? (
          <Button
            label="Re-register this device for push"
            kind="secondary"
            icon="notifications"
            loading={busy === 'push'}
            onPress={async () => {
              setBusy('push');
              const r = await registerForPush();
              setBusy(null);
              showToast(r.status === 'registered' ? { title: 'Push registered', tone: 'ok' } : { title: 'Push not registered', body: 'reason' in r ? r.reason : 'Permission denied', tone: 'error' });
            }}
          />
        ) : (
          <Text variant="small" tone="muted">
            Push notifications work in the iOS and Android apps, not in the web preview.
          </Text>
        )}
      </Card>

      <SectionTitle>Data</SectionTitle>
      <Button
        label="Export history (JSON)"
        kind="secondary"
        icon="share-outline"
        loading={busy === 'export'}
        disabled={!s.online}
        onPress={async () => {
          setBusy('export');
          try {
            const r = await exportHistory();
            showToast({ title: r === 'shared' ? 'Export ready' : 'Export saved', tone: 'ok' });
          } catch (e) {
            showToast({ title: 'Export failed', body: messageForError(e), tone: 'error' });
          } finally {
            setBusy(null);
          }
        }}
      />

      <SectionTitle>Privacy</SectionTitle>
      <Card style={{ gap: space.xs }}>
        <Text variant="small">What this app stores on your phone:</Text>
        <Text variant="small" tone="muted">• Access and refresh tokens, only in the secure keystore (iOS Keychain / Android Keystore).</Text>
        <Text variant="small" tone="muted">• The last synced events, approvals, messages and agent list, so it works offline.</Text>
        <Text variant="small" tone="muted">• Unsent messages and decisions (until delivered), read markers and these settings.</Text>
        <Text variant="small" tone="muted">• No passwords, no analytics, no third-party trackers. Data goes only to your server{s.settings.pushPrompted ? ' and, for push, Apple/Google via Expo' : ''}.</Text>
        <Text variant="small" tone="muted">Signing out deletes all of it from this device.</Text>
      </Card>

      {IS_MOCK ? (
        <>
          <SectionTitle>Mock mode (development)</SectionTitle>
          <Card style={{ gap: space.sm }}>
            <ToggleRow
              label="Simulate offline"
              hint="The fake server stops answering, so you can try the outbox."
              value={mockOffline}
              onChange={(v) => {
                getMockServer().online = !v;
                setMockOffline(v);
                setOnline(!v);
                if (!v) void syncNow();
              }}
            />
          </Card>
        </>
      ) : null}

      <View style={{ marginTop: space.xl }}>
        <Button label="Sign out of this device" kind="danger" icon="log-out" onPress={() => setConfirm({ kind: 'logout' })} />
      </View>

      <ConfirmDialog
        visible={!!confirm}
        title={confirm?.kind === 'logout' ? 'Sign out?' : `Log out ${confirm?.kind === 'revoke' ? (confirm.session.deviceName ?? 'device') : ''}?`}
        body={confirm?.kind === 'logout' ? 'This revokes this session and deletes all Control Center data from this device. You will need a new pairing code.' : 'That device will be signed out immediately.'}
        confirmLabel={confirm?.kind === 'logout' ? 'Sign out' : 'Log out device'}
        confirmKind="danger"
        busy={busy === 'confirm'}
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!confirm) return;
          setBusy('confirm');
          try {
            if (confirm.kind === 'logout') await logout();
            else {
              await getClient()?.revokeSession(confirm.session.id);
              await loadSessions();
              showToast({ title: 'Device logged out', tone: 'ok' });
            }
            setConfirm(null);
          } catch (e) {
            showToast({ title: 'Failed', body: messageForError(e), tone: 'error' });
          } finally {
            setBusy(null);
          }
        }}
      />
    </Screen>
  );
}
