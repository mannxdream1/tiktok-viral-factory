import { Ionicons } from '@expo/vector-icons';
import { Pressable, View } from 'react-native';
import type { Approval, ApprovalStatus, Event, Risk, Severity } from '../api/types';
import { actorId, humanize, timeAgo, timeUntil } from '../lib/format';
import { useApp } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space, teamColor, type Colors } from '../theme/tokens';
import { Pill, Row, Text, type IconName } from './ui';

export function severityStyle(c: Colors, s: Severity): { color: string; bg: string; icon: IconName; label: string } {
  if (s === 'urgent') return { color: c.urgent, bg: c.urgentBg, icon: 'alert-circle', label: 'Urgent' };
  if (s === 'update') return { color: c.info, bg: c.infoBg, icon: 'sync-circle', label: 'Update' };
  return { color: c.textMuted, bg: c.neutralBg, icon: 'document-text', label: 'Report' };
}

export function TeamPill({ team }: { team?: string }) {
  const { c } = useTheme();
  if (!team) return null;
  const icon: IconName = team === 'tech' ? 'code-slash' : team === 'studio' ? 'film' : 'planet';
  return <Pill label={humanize(team)} color={teamColor(c, team)} icon={icon} />;
}

export function EventRow({ ev, unread, onPress }: { ev: Event; unread: boolean; onPress: () => void }) {
  const agentName = useApp((st) => st.cache.agents.find((x) => x.id === actorId(ev.actor))?.name);
  const actorLabel = ev.actor === 'owner' ? 'You' : ev.actor === 'system' ? 'System' : agentName ?? actorId(ev.actor);
  const { c } = useTheme();
  const sv = severityStyle(c, ev.severity);
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${sv.label}${unread ? ', unread' : ''}: ${ev.title}. ${timeAgo(ev.ts)}`}
      style={({ pressed }) => [
        {
          flexDirection: 'row',
          backgroundColor: pressed ? c.surfaceAlt : ev.severity === 'urgent' && unread ? c.urgentBg : c.surface,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: c.border,
          overflow: 'hidden',
          minHeight: 64,
        },
      ]}
    >
      <View style={{ width: 5, backgroundColor: sv.color }} />
      <View style={{ paddingVertical: space.md, paddingLeft: space.md }}>
        <Ionicons name={sv.icon} size={22} color={sv.color} />
      </View>
      <View style={{ flex: 1, padding: space.md, gap: 4 }}>
        <Row style={{ justifyContent: 'space-between' }}>
          <Text variant="small" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {actorLabel} · {timeAgo(ev.ts)}
          </Text>
          {unread ? <View accessibilityElementsHidden style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: c.primary }} /> : null}
        </Row>
        <Text variant="body" numberOfLines={2} style={{ fontWeight: unread ? '700' : '400' }}>
          {ev.title}
        </Text>
        {ev.body ? (
          <Text variant="small" tone="muted" numberOfLines={2}>
            {ev.body}
          </Text>
        ) : null}
        <Row>
          <TeamPill team={ev.team} />
          {ev.refType === 'approval' ? <Pill label="Approval" color={c.primary} icon="shield-checkmark" /> : null}
        </Row>
      </View>
    </Pressable>
  );
}

export function RiskBadge({ risk, large }: { risk: Risk; large?: boolean }) {
  const { c } = useTheme();
  const m = {
    high: { color: c.urgent, bg: c.urgentBg, icon: 'warning' as IconName, label: 'HIGH RISK' },
    medium: { color: c.warning, bg: c.warningBg, icon: 'alert' as IconName, label: 'MEDIUM RISK' },
    low: { color: c.ok, bg: c.okBg, icon: 'checkmark-circle' as IconName, label: 'LOW RISK' },
  }[risk];
  return (
    <View
      accessible
      accessibilityLabel={`${risk} risk`}
      style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: m.bg, borderColor: m.color, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: large ? 12 : 8, paddingVertical: large ? 6 : 3, alignSelf: 'flex-start' }}
    >
      <Ionicons name={m.icon} size={large ? 16 : 13} color={m.color} />
      <Text variant="caption" style={{ color: m.color }}>
        {m.label}
      </Text>
    </View>
  );
}

export function statusLabel(s: ApprovalStatus): string {
  return s === 'revision_requested' ? 'Revision requested' : humanize(s);
}

export function StatusPill({ status, queued }: { status: ApprovalStatus; queued?: boolean }) {
  const { c } = useTheme();
  if (queued) return <Pill label="Decision queued" color={c.warning} icon="time" />;
  const map: Record<ApprovalStatus, { color: string; icon: IconName }> = {
    pending: { color: c.primary, icon: 'hourglass' },
    approved: { color: c.ok, icon: 'checkmark' },
    executed: { color: c.ok, icon: 'checkmark-done' },
    rejected: { color: c.textMuted, icon: 'close' },
    revision_requested: { color: c.warning, icon: 'create' },
    cancelled: { color: c.textMuted, icon: 'ban' },
    failed: { color: c.urgent, icon: 'close-circle' },
    expired: { color: c.textMuted, icon: 'timer' },
  };
  return <Pill label={statusLabel(status)} color={map[status].color} icon={map[status].icon} />;
}

export function ApprovalCard({ a, queued, onPress, agentName }: { a: Approval; queued?: boolean; onPress: () => void; agentName?: string }) {
  const { c } = useTheme();
  const pending = a.status === 'pending' && !queued;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${pending ? 'Pending' : statusLabel(a.status)} approval, ${a.risk} risk: ${a.title}. Requested by ${agentName ?? a.requestedBy}.`}
      style={({ pressed }) => ({
        backgroundColor: pressed ? c.surfaceAlt : c.surface,
        borderRadius: radius.md,
        borderWidth: 1,
        borderColor: pending && a.risk === 'high' ? c.urgent : c.border,
        borderLeftWidth: 5,
        borderLeftColor: pending ? (a.risk === 'high' ? c.urgent : a.risk === 'medium' ? c.warning : c.ok) : c.border,
        padding: space.lg,
        gap: space.sm,
      })}
    >
      <Row style={{ flexWrap: 'wrap' }}>
        <StatusPill status={a.status} queued={queued} />
        <RiskBadge risk={a.risk} />
      </Row>
      <Text variant="h3">{a.title}</Text>
      <Text variant="small" tone="muted">
        {agentName ?? a.requestedBy} · {timeAgo(a.createdAt)}
        {a.status === 'pending' && a.expiresAt ? ` · expires ${timeUntil(a.expiresAt)}` : ''}
      </Text>
    </Pressable>
  );
}
