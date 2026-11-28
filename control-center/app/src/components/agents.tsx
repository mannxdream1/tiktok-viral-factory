import { useState } from 'react';
import { Switch, View } from 'react-native';
import type { Agent, Team } from '../api/types';
import { ConfirmDialog, Row, Text } from './ui';
import { timeAgo } from '../lib/format';
import { messageForError, setAgentEnabled, showToast } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

export const TEAM_INFO: Record<Team, { title: string; blurb: string }> = {
  core: { title: 'Core', blurb: 'MmannXdream and the guardians: routing, health, incidents, secrets' },
  studio: { title: 'Studio', blurb: 'Content teams: research, story, production, thumbnails, publishing' },
  tech: { title: 'Tech', blurb: 'Engineering: pipeline, media, integrations, CI and releases' },
};

export function AgentRow({ agent, onToggle }: { agent: Agent; onToggle: (a: Agent) => void }) {
  const { c } = useTheme();
  const recent = agent.lastSeenAt && Date.now() - new Date(agent.lastSeenAt).getTime() < 30 * 60_000;
  const state = !agent.enabled ? 'Disabled' : recent ? 'Active' : 'Idle';
  const dot = !agent.enabled ? c.textMuted : recent ? c.ok : c.warning;
  return (
    <Row style={{ minHeight: 60, paddingVertical: space.sm, borderTopWidth: 1, borderColor: c.border }} gap={space.md}>
      <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: dot, borderWidth: agent.enabled ? 0 : 1, borderColor: c.textMuted }} />
      <View style={{ flex: 1 }}>
        <Text variant="body" style={{ fontWeight: '600', opacity: agent.enabled ? 1 : 0.7 }}>
          {agent.name}
        </Text>
        <Text variant="small" tone="muted" numberOfLines={1}>
          {state} · seen {timeAgo(agent.lastSeenAt)}
        </Text>
      </View>
      <Switch
        value={agent.enabled}
        onValueChange={() => onToggle(agent)}
        accessibilityLabel={`${agent.name}, ${agent.enabled ? 'enabled' : 'disabled'}`}
        accessibilityHint={agent.enabled ? 'Disables this agent' : 'Enables this agent'}
        trackColor={{ true: c.ok, false: c.border }}
        thumbColor={c.surface}
      />
    </Row>
  );
}

export function useAgentToggle() {
  const [target, setTarget] = useState<Agent | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = (
    <ConfirmDialog
      visible={!!target}
      title={target ? `${target.enabled ? 'Disable' : 'Enable'} ${target.name}?` : ''}
      body={
        target?.enabled
          ? 'A disabled agent is blocked from every write (events, approvals, execution) until you enable it again.'
          : 'The agent can report, ask for approvals and run approved work again.'
      }
      confirmLabel={target?.enabled ? 'Disable agent' : 'Enable agent'}
      confirmKind={target?.enabled ? 'danger' : 'ok'}
      busy={busy}
      onCancel={() => setTarget(null)}
      onConfirm={async () => {
        if (!target) return;
        setBusy(true);
        try {
          await setAgentEnabled(target.id, !target.enabled);
          showToast({ title: `${target.name} ${target.enabled ? 'disabled' : 'enabled'}`, tone: 'ok' });
          setTarget(null);
        } catch (e) {
          showToast({ title: 'Could not change agent', body: messageForError(e), tone: 'error' });
        } finally {
          setBusy(false);
        }
      }}
    />
  );
  return { ask: setTarget, dialog };
}

