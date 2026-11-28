import { router } from 'expo-router';
import { useMemo } from 'react';
import { ApprovalCard } from '../../components/domain';
import { Screen } from '../../components/Screen';
import { EmptyState, SectionTitle } from '../../components/ui';
import { queuedDecisionFor, useApp } from '../../state/app';
import { sortApprovals } from '../../sync/merge';

export default function Approvals() {
  const approvals = useApp((s) => s.cache.approvals);
  const agents = useApp((s) => s.cache.agents);
  const outbox = useApp((s) => s.outbox);
  const sorted = useMemo(() => sortApprovals(approvals), [approvals]);
  const name = (id: string) => agents.find((a) => a.id === id)?.name ?? id;
  const pending = sorted.filter((a) => a.status === 'pending');
  const rest = sorted.filter((a) => a.status !== 'pending');

  const card = (a: (typeof sorted)[number]) => (
    <ApprovalCard key={a.id} a={a} agentName={name(a.requestedBy)} queued={!!queuedDecisionFor(a.id, outbox)} onPress={() => router.push(`/approval/${encodeURIComponent(a.id)}`)} />
  );

  return (
    <Screen title="Approvals" subtitle={pending.length ? `${pending.length} waiting for you` : 'Nothing waiting'} refreshable>
      <SectionTitle>{`Pending (${pending.length})`}</SectionTitle>
      {pending.length ? pending.map(card) : <EmptyState icon="shield-checkmark" title="No pending approvals" body="When an agent needs your OK, it shows up here and you get a notification." />}
      {rest.length ? <SectionTitle>History</SectionTitle> : null}
      {rest.map(card)}
    </Screen>
  );
}
