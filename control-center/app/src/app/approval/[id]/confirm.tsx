import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { buildDecisionRequest, CONFIRM_WORD, isConfirmTextValid } from '../../../approvals/decision';
import { RiskBadge } from '../../../components/domain';
import { Screen } from '../../../components/Screen';
import { Button, Card, EmptyState, Field, Row, Text } from '../../../components/ui';
import { humanize, summarizePayload } from '../../../lib/format';
import { hapticSuccess } from '../../../lib/haptics';
import { ulid } from '../../../lib/ids';
import { authenticateOwner } from '../../../services/security';
import { messageForError, showToast, submitDecision, useApp } from '../../../state/app';
import { useTheme } from '../../../theme/ThemeProvider';
import { space } from '../../../theme/tokens';

/** Dedicated confirmation for high-risk approvals: restate, type CONFIRM, then biometrics/passcode. */
export default function ConfirmHighRisk() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = useApp((s) => s.cache.approvals.find((x) => x.id === id));
  const agent = useApp((s) => s.cache.agents.find((x) => x.id === a?.requestedBy));
  const deviceSecured = useApp((s) => s.deviceSecured);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One idempotency key for this confirmation, so a double tap can't create two decisions.
  const [clientId] = useState(() => ulid());

  if (!a) {
    return (
      <Screen title="Confirm" back>
        <EmptyState icon="search" title="Approval not found" />
      </Screen>
    );
  }

  const go = async () => {
    setError(null);
    setBusy(true);
    try {
      const auth = await authenticateOwner('Approve high-risk action');
      if (!auth.ok) {
        setError('Verification failed or was cancelled. Nothing was sent.');
        return;
      }
      const req = buildDecisionRequest({ approval: a, decision: 'approve', clientId, confirmation: { typed, authenticated: auth.ok } });
      const r = await submitDecision(a.id, req);
      hapticSuccess();
      showToast(r.state === 'queued' ? { title: 'Approval queued', body: 'It will be sent when you are back online.', tone: 'info' } : { title: 'High-risk action approved', tone: 'ok' });
      router.back();
    } catch (e) {
      setError(messageForError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen title="Confirm high-risk action" back>
      <Card accent={c.urgent} style={{ gap: space.sm, backgroundColor: c.urgentBg }}>
        <Row>
          <Ionicons name="warning" size={22} color={c.urgent} />
          <Text variant="h3" style={{ color: c.urgent, flex: 1 }}>
            You are about to approve a high-risk action
          </Text>
        </Row>
        <RiskBadge risk={a.risk} large />
      </Card>
      <Card style={{ gap: space.xs }}>
        <Text variant="caption" tone="muted">
          ACTION
        </Text>
        <Text variant="h3">{a.title}</Text>
        <Text style={{ fontFamily: 'monospace' }}>{a.action}</Text>
        {summarizePayload(a.payload).map((p) => (
          <Text key={p.key} variant="small" tone="muted">
            {humanize(p.key)}: {p.value}
          </Text>
        ))}
        <Text variant="small" tone="muted">
          Will be run by {agent?.name ?? a.requestedBy}
        </Text>
      </Card>
      <Card style={{ gap: space.xs }}>
        <Text variant="caption" tone="muted">
          RISKS
        </Text>
        <Text>{a.risks}</Text>
        <Row style={{ marginTop: space.xs }}>
          <Ionicons name={a.reversible ? 'arrow-undo' : 'lock-closed'} size={18} color={a.reversible ? c.ok : c.urgent} />
          <Text style={{ flex: 1, fontWeight: '700', color: a.reversible ? c.ok : c.urgent }}>
            {a.reversible ? `Rollback: ${a.rollback ?? 'supported'}` : 'This cannot be undone.'}
          </Text>
        </Row>
      </Card>
      <Field
        label={`Type ${CONFIRM_WORD} to continue`}
        value={typed}
        onChangeText={setTyped}
        autoCapitalize="characters"
        autoCorrect={false}
        placeholder={CONFIRM_WORD}
        accessibilityHint={`Type the word ${CONFIRM_WORD} in capital letters`}
        error={error ?? undefined}
      />
      <View style={{ gap: space.sm }}>
        <Button
          label="Verify and approve"
          kind="danger"
          icon="finger-print"
          onPress={go}
          loading={busy}
          disabled={!isConfirmTextValid(typed)}
          accessibilityHint="Asks for Face ID, fingerprint or your device passcode, then approves"
        />
        <Button label="Go back" kind="secondary" onPress={() => router.back()} disabled={busy} />
      </View>
      <Text variant="small" tone="muted">
        {deviceSecured
          ? 'Next you will be asked for Face ID, fingerprint or your device passcode.'
          : 'This device has no screen lock, so only the typed confirmation protects this step. Set a passcode on your phone for stronger protection.'}
      </Text>
    </Screen>
  );
}
