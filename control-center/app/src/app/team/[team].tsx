import { router, useLocalSearchParams } from 'expo-router';
import { useMemo } from 'react';
import type { Team } from '../../api/types';
import { AgentRow, TEAM_INFO, useAgentToggle } from '../../components/agents';
import { ApprovalCard, EventRow } from '../../components/domain';
import { Screen } from '../../components/Screen';
import { Card, EmptyState, SectionTitle, Text } from '../../components/ui';
import { hrefFor } from '../../services/push';
import { markRead, queuedDecisionFor, useApp } from '../../state/app';
import { sortApprovals } from '../../sync/merge';
import { useTheme } from '../../theme/ThemeProvider';
import { teamColor } from '../../theme/tokens';

/** A team's workspace: its agents, its approval queue and its recent activity. */
export default function TeamWorkspace() {
  const { c } = useTheme();
  const { team } = useLocalSearchParams<{ team: Team }>();
  const agents = useApp((s) => s.cache.agents);
  const approvals = useApp((s) => s.cache.approvals);
  const events = useApp((s) => s.cache.events);
  const readIds = useApp((s) => s.readIds);
  const outbox = useApp((s) => s.outbox);
  const { ask, dialog } = useAgentToggle();
  const info = TEAM_INFO[team] ?? { title: team, blurb: '' };

  const members = agents.filter((a) => a.team === team);
  const ids = new Set(members.map((a) => a.id));
  const queue = useMemo(() => sortApprovals(approvals.filter((a) => ids.has(a.requestedBy))), [approvals, agents, team]);
  const recent = useMemo(
    () => events.filter((e) => e.team === team || ids.has(e.actor.replace(/^agent:/, ''))).slice(-15).reverse(),
    [events, agents, team],
  );
  const name = (id: string) => agents.find((a) => a.id === id)?.name ?? id;

  return (
    <Screen title={`${info.title} team`} subtitle={info.blurb} back refreshable>
      <SectionTitle>{`Agents (${members.length})`}</SectionTitle>
      <Card accent={teamColor(c, team)} style={{ paddingVertical: 0 }}>
        {members.map((a) => (
          <AgentRow key={a.id} agent={a} onToggle={ask} />
        ))}
      </Card>
      <SectionTitle>{`Task queue: approvals (${queue.filter((a) => a.status === 'pending').length} pending)`}</SectionTitle>
      {queue.length ? (
        queue.map((a) => <ApprovalCard key={a.id} a={a} agentName={name(a.requestedBy)} queued={!!queuedDecisionFor(a.id, outbox)} onPress={() => router.push(`/approval/${encodeURIComponent(a.id)}`)} />)
      ) : (
        <Text tone="muted">No approvals from this team.</Text>
      )}
      <SectionTitle>Recent activity</SectionTitle>
      {recent.length ? (
        recent.map((e) => (
          <EventRow
            key={e.id}
            ev={e}
            unread={!readIds[e.id]}
            onPress={() => {
              markRead([e.id]);
              const href = hrefFor({ eventId: e.id, refType: e.refType, refId: e.refId });
              if (href) router.push(href as never);
            }}
          />
        ))
      ) : (
        <EmptyState icon="pulse" title="Quiet" body="No recent activity from this team." />
      )}
      {dialog}
    </Screen>
  );
}
