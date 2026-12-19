import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Card, ConfirmDialog, Field, Row, Text } from '../components/ui';
import { dateTime } from '../lib/format';
import { hapticWarning } from '../lib/haptics';
import { authenticateOwner } from '../services/security';
import { messageForError, pauseAll, resumeAll, showToast, useApp } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';

export default function Control() {
  const { c } = useTheme();
  const control = useApp((s) => s.cache.control);
  const agents = useApp((s) => s.cache.agents);
  const online = useApp((s) => s.online);
  const isOwner = useApp((s) => (s.user?.role ?? 'owner') === 'owner');
  const [dialog, setDialog] = useState<'pause' | 'resume' | null>(null);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);

  const run = async () => {
    setError(undefined);
    if (dialog === 'pause' && !reason.trim()) {
      setError('Say why you are stopping the agents. It is recorded in the audit log.');
      return;
    }
    setBusy(true);
    try {
      if (dialog === 'pause') {
        const auth = await authenticateOwner('Emergency stop: pause all agents');
        if (!auth.ok) {
          setError('Verification failed or was cancelled. Agents are still running.');
          return;
        }
        await pauseAll(reason.trim());
        hapticWarning();
        showToast({ title: 'All agents paused', body: 'Agents can still report, but cannot act.', tone: 'urgent' });
      } else {
        await resumeAll();
        showToast({ title: 'Agents resumed', tone: 'ok' });
      }
      setDialog(null);
      setReason('');
    } catch (e) {
      setError(messageForError(e));
    } finally {
      setBusy(false);
    }
  };

  const enabled = agents.filter((a) => a.enabled).length;
  return (
    <Screen title="Control" back refreshable>
      <Card accent={control.paused ? c.urgent : c.ok} style={{ gap: space.sm, backgroundColor: control.paused ? c.urgentBg : c.surface }}>
        <Row>
          <Ionicons name={control.paused ? 'pause-circle' : 'play-circle'} size={32} color={control.paused ? c.urgent : c.ok} />
          <View style={{ flex: 1 }}>
            <Text variant="h2">{control.paused ? 'All agents paused' : 'Agents running'}</Text>
            <Text variant="small" tone="muted">
              {control.paused ? `Since ${dateTime(control.pausedAt)}${control.pausedBy ? ` by ${control.pausedBy}` : ''}` : `${enabled} of ${agents.length} agents enabled`}
            </Text>
          </View>
        </Row>
        {control.paused && control.reason ? <Text>Reason: {control.reason}</Text> : null}
      </Card>

      {!control.paused ? (
        <View style={{ gap: space.md }}>
          <Text tone="muted">
            The emergency stop pauses every agent at once. While paused, agents can still report what they see, but every other action (approvals, execution, messages) is blocked by the server.
          </Text>
          <Button
            label="EMERGENCY STOP"
            kind="danger"
            icon="hand-left"
            onPress={() => setDialog('pause')}
            disabled={!online || !isOwner}
            style={{ minHeight: 72, borderRadius: radius.lg }}
            accessibilityHint="Asks for a reason, confirmation and biometrics, then pauses all agents"
          />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          <Text tone="muted">Resuming lets agents continue. Pending approvals stay pending until you decide.</Text>
          <Button label="Resume all agents" kind="ok" icon="play" onPress={() => setDialog('resume')} disabled={!online || !isOwner} style={{ minHeight: 60 }} />
        </View>
      )}
      {!online ? (
        <Text variant="small" tone="warning">
          You're offline. Control actions need a live connection and are never queued.
        </Text>
      ) : null}
      {!isOwner ? (
        <Text variant="small" tone="muted">
          Viewer sessions can see status but not change it.
        </Text>
      ) : null}

      <ConfirmDialog
        visible={dialog !== null}
        title={dialog === 'pause' ? 'Pause all agents?' : 'Resume all agents?'}
        body={dialog === 'pause' ? `This stops all ${agents.length} agents from acting until you resume. You will be asked to verify with biometrics or your passcode.` : undefined}
        confirmLabel={dialog === 'pause' ? 'Verify and stop everything' : 'Resume'}
        confirmKind={dialog === 'pause' ? 'danger' : 'ok'}
        busy={busy}
        onCancel={() => {
          setDialog(null);
          setError(undefined);
        }}
        onConfirm={() => void run()}
      >
        {dialog === 'pause' ? (
          <Field label="Reason (required)" value={reason} onChangeText={setReason} multiline placeholder="e.g. wrong captions going out" error={error} />
        ) : error ? (
          <Text tone="urgent">{error}</Text>
        ) : null}
      </ConfirmDialog>
    </Screen>
  );
}
