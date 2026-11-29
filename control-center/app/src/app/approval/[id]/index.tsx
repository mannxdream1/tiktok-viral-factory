import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Linking, Pressable, View } from 'react-native';
import type { Decision } from '../../../api/types';
import { allowedDecisions, buildDecisionRequest, isExpired, requiresHighRiskConfirmation } from '../../../approvals/decision';
import { RiskBadge, StatusPill, TeamPill } from '../../../components/domain';
import { Screen } from '../../../components/Screen';
import { Button, Card, ConfirmDialog, EmptyState, Field, Row, SectionTitle, Text } from '../../../components/ui';
import { dateTime, humanize, summarizePayload, timeAgo, timeUntil } from '../../../lib/format';
import { hapticSuccess } from '../../../lib/haptics';
import { ulid } from '../../../lib/ids';
import { applyApproval, getClient, messageForError, queuedDecisionFor, showToast, submitDecision, useApp } from '../../../state/app';
import { useTheme } from '../../../theme/ThemeProvider';
import { MIN_TOUCH, space } from '../../../theme/tokens';

const COPY: Record<Exclude<Decision, 'approve'>, { title: string; body: string; button: string }> = {
  reject: { title: 'Reject this request?', body: 'The agent will not run this action.', button: 'Reject' },
  request_revision: { title: 'Request a revision', body: 'Tell the agent what to change. It will send a new request.', button: 'Send revision request' },
  cancel: { title: 'Cancel this approval?', body: 'It was approved but has not run yet. Cancelling stops it from running.', button: 'Cancel approval' },
};

export default function ApprovalDetail() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const a = useApp((s) => s.cache.approvals.find((x) => x.id === id));
  const agent = useApp((s) => s.cache.agents.find((x) => x.id === a?.requestedBy));
  const outbox = useApp((s) => s.outbox);
  const online = useApp((s) => s.online);
  const [dialog, setDialog] = useState<Decision | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [noteError, setNoteError] = useState<string | undefined>();
  const insets = useSafeAreaInsets();

  // Fresh copy when opened (e.g. from a notification).
  useEffect(() => {
    if (!id || !online) return;
    getClient()
      ?.approval(id)
      .then(applyApproval)
      .catch(() => undefined);
  }, [id, online]);

  if (!a) {
    return (
      <Screen title="Approval" back>
        <EmptyState icon="search" title="Not found" body="This approval isn't on this device yet. Pull to refresh the inbox when you're online." />
      </Screen>
    );
  }

  const queued = queuedDecisionFor(a.id, outbox);
  const allowed = queued ? [] : allowedDecisions(a);
  const payload = summarizePayload(a.payload);

  const decide = async (d: Decision) => {
    if (requiresHighRiskConfirmation(a, d)) {
      router.push(`/approval/${encodeURIComponent(a.id)}/confirm`);
      return;
    }
    setBusy(true);
    setNoteError(undefined);
    try {
      const req = buildDecisionRequest({ approval: a, decision: d, clientId: ulid(), note });
      const r = await submitDecision(a.id, req);
      hapticSuccess();
      setDialog(null);
      setNote('');
      showToast(r.state === 'queued' ? { title: 'Decision queued', body: 'It will be sent when you are back online.', tone: 'info' } : { title: doneLabel(d), tone: 'ok' });
    } catch (e) {
      if (e instanceof Error && e.name === 'DecisionError') setNoteError(e.message);
      else showToast({ title: 'Could not send decision', body: messageForError(e), tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  const footer = allowed.length ? (
    <View style={{ backgroundColor: c.surface, borderTopWidth: 1, borderColor: c.border, padding: space.md, paddingBottom: space.md + insets.bottom, gap: space.sm }}>
      {!online ? (
        <Text variant="small" tone="warning">
          Offline: your decision will be queued and sent when you reconnect.
        </Text>
      ) : null}
      {allowed.includes('approve') ? (
        <Button
          label={a.risk === 'high' ? 'Approve (high risk)…' : 'Approve'}
          kind={a.risk === 'high' ? 'danger' : 'ok'}
          icon={a.risk === 'high' ? 'warning' : 'checkmark-circle'}
          onPress={() => (a.risk === 'high' ? void decide('approve') : setDialog('approve'))}
          accessibilityHint={a.risk === 'high' ? 'Opens a confirmation screen' : undefined}
        />
      ) : null}
      {allowed.includes('reject') ? (
        <Row gap={space.sm} style={{ alignItems: 'stretch' }}>
          <Button label="Request revision" kind="secondary" onPress={() => setDialog('request_revision')} style={{ flex: 1 }} />
          <Button label="Reject" kind="secondary" onPress={() => setDialog('reject')} style={{ flex: 1 }} />
        </Row>
      ) : null}
      {allowed.includes('cancel') ? <Button label="Cancel before it runs" kind="danger" icon="ban" onPress={() => setDialog('cancel')} /> : null}
    </View>
  ) : undefined;

  return (
    <Screen title="Approval" back refreshable footer={footer}>
      <Row style={{ flexWrap: 'wrap', alignItems: 'center' }}>
        <StatusPill status={queued ? queued.status : a.status} queued={!!queued} />
        <RiskBadge risk={a.risk} large />
        <TeamPill team={agent?.team} />
      </Row>
      <Text variant="h2">{a.title}</Text>
      <Text tone="muted">
        Requested by <Text style={{ fontWeight: '700' }}>{agent?.name ?? a.requestedBy}</Text> · {timeAgo(a.createdAt)}
      </Text>
      {a.status === 'pending' && a.expiresAt ? (
        <Row>
          <Ionicons name="timer-outline" size={18} color={isExpired(a) ? c.urgent : c.textMuted} />
          <Text variant="small" tone={isExpired(a) ? 'urgent' : 'muted'}>
            {isExpired(a) ? 'Expired' : `Expires ${timeUntil(a.expiresAt)} (${dateTime(a.expiresAt)})`}
          </Text>
        </Row>
      ) : null}

      <Section icon="flash" title="What" color={c.primary}>
        <Text variant="small" tone="muted">
          Action
        </Text>
        <Text style={{ fontFamily: 'monospace', fontWeight: '700' }}>{a.action}</Text>
        {payload.length ? (
          <View style={{ gap: 4, marginTop: space.sm }}>
            {payload.map((p) => (
              <Row key={p.key} style={{ alignItems: 'flex-start' }}>
                <Text variant="small" tone="muted" style={{ width: 96 }}>
                  {humanize(p.key)}
                </Text>
                <Text variant="small" style={{ flex: 1 }}>
                  {p.value}
                </Text>
              </Row>
            ))}
          </View>
        ) : null}
      </Section>
      <Section icon="help-circle" title="Why" color={c.info}>
        <Text>{a.why}</Text>
      </Section>
      <Section icon="checkmark-circle" title="Expected result" color={c.ok}>
        <Text>{a.expectedResult}</Text>
      </Section>
      <Section icon="warning" title="Risks" color={a.risk === 'high' ? c.urgent : a.risk === 'medium' ? c.warning : c.ok}>
        <Text>{a.risks}</Text>
      </Section>
      <Section icon={a.reversible ? 'arrow-undo' : 'lock-closed'} title={a.reversible ? 'Reversible' : 'Not reversible'} color={a.reversible ? c.ok : c.urgent}>
        <Text>{a.reversible ? (a.rollback ?? 'Can be undone.') : 'This cannot be undone once it runs.'}</Text>
      </Section>

      {a.decision ? (
        <>
          <SectionTitle>Decision record</SectionTitle>
          <Card style={{ gap: 4 }}>
            <Text variant="h3">{doneLabel(a.decision.decision)}</Text>
            <Text variant="small" tone="muted">
              by {a.decision.by} · {dateTime(a.decision.at)}
              {a.decision.confirmedHighRisk ? ' · high-risk confirmed' : ''}
            </Text>
            {a.decision.note ? <Text>"{a.decision.note}"</Text> : null}
          </Card>
        </>
      ) : null}
      {a.execution ? (
        <>
          <SectionTitle>Execution</SectionTitle>
          <Card accent={a.execution.ok ? c.ok : c.urgent} style={{ gap: space.xs }}>
            <Row>
              <Ionicons name={a.execution.ok ? 'checkmark-done-circle' : 'close-circle'} size={20} color={a.execution.ok ? c.ok : c.urgent} />
              <Text variant="h3">{a.execution.ok ? 'Succeeded' : 'Failed'}</Text>
            </Row>
            <Text variant="small" tone="muted">
              {dateTime(a.execution.at)}
            </Text>
            <Text>{a.execution.summary}</Text>
            {a.execution.artifacts?.map((art) => (
              <Pressable
                key={art.url}
                onPress={() => void Linking.openURL(art.url)}
                accessibilityRole="link"
                accessibilityLabel={`Open artifact ${art.name}`}
                style={{ minHeight: MIN_TOUCH, flexDirection: 'row', alignItems: 'center', gap: space.sm }}
              >
                <Ionicons name="document-attach" size={18} color={c.primary} />
                <Text tone="primary" style={{ textDecorationLine: 'underline' }}>
                  {art.name}
                </Text>
              </Pressable>
            ))}
          </Card>
        </>
      ) : a.status === 'approved' ? (
        <Text tone="muted">Approved. Waiting for the agent to run it.</Text>
      ) : null}

      <ConfirmDialog
        visible={dialog !== null}
        title={dialog === 'approve' ? 'Approve this request?' : dialog ? COPY[dialog].title : ''}
        body={dialog === 'approve' ? `${agent?.name ?? a.requestedBy} will run: ${a.action}.` : dialog ? COPY[dialog].body : undefined}
        confirmLabel={dialog === 'approve' ? 'Approve' : dialog ? COPY[dialog].button : ''}
        confirmKind={dialog === 'approve' ? 'ok' : dialog === 'cancel' ? 'danger' : 'primary'}
        busy={busy}
        onCancel={() => {
          setDialog(null);
          setNoteError(undefined);
        }}
        onConfirm={() => dialog && void decide(dialog)}
      >
        {dialog === 'request_revision' || dialog === 'reject' ? (
          <Field
            label={dialog === 'request_revision' ? 'What should change?' : 'Note (optional)'}
            value={note}
            onChangeText={setNote}
            multiline
            error={noteError}
            placeholder={dialog === 'request_revision' ? 'e.g. publish 6 now and 6 tomorrow' : ''}
          />
        ) : null}
      </ConfirmDialog>
    </Screen>
  );
}

function doneLabel(d: Decision) {
  return d === 'approve' ? 'Approved' : d === 'reject' ? 'Rejected' : d === 'cancel' ? 'Cancelled' : 'Revision requested';
}

function Section({ icon, title, color, children }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; color: string; children: React.ReactNode }) {
  return (
    <Card accent={color} style={{ gap: space.xs }}>
      <Row>
        <Ionicons name={icon} size={18} color={color} />
        <Text variant="caption" style={{ color, textTransform: 'uppercase' }} accessibilityRole="header">
          {title}
        </Text>
      </Row>
      {children}
    </Card>
  );
}

