import { router, useLocalSearchParams } from 'expo-router';
import { useEffect } from 'react';
import { severityStyle, TeamPill } from '../../components/domain';
import { Screen } from '../../components/Screen';
import { Button, Card, EmptyState, Pill, Row, Text } from '../../components/ui';
import { dateTime, humanize } from '../../lib/format';
import { markRead, useApp } from '../../state/app';
import { useTheme } from '../../theme/ThemeProvider';
import { space } from '../../theme/tokens';

export default function EventDetail() {
  const { c } = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const ev = useApp((s) => s.cache.events.find((e) => e.id === id));
  useEffect(() => {
    if (id) markRead([id]);
  }, [id]);
  if (!ev) {
    return (
      <Screen title="Event" back refreshable>
        <EmptyState icon="search" title="Not on this device yet" body="Pull down to sync, or find it in the Activity log." />
      </Screen>
    );
  }
  const sv = severityStyle(c, ev.severity);
  return (
    <Screen title="Event" back>
      <Card accent={sv.color} style={{ gap: space.sm }}>
        <Row style={{ flexWrap: 'wrap' }}>
          <Pill label={sv.label} color={sv.color} bg={sv.bg} icon={sv.icon} />
          <TeamPill team={ev.team} />
          <Pill label={humanize(ev.kind)} color={c.textMuted} />
        </Row>
        <Text variant="h2">{ev.title}</Text>
        <Text variant="small" tone="muted">
          {ev.actor} · {dateTime(ev.ts)} · #{ev.seq}
        </Text>
        {ev.body ? <Text>{ev.body}</Text> : null}
      </Card>
      {ev.data && Object.keys(ev.data).length ? (
        <Card style={{ gap: 4 }}>
          <Text variant="caption" tone="muted">
            DETAILS
          </Text>
          {Object.entries(ev.data).map(([k, v]) => (
            <Text key={k} variant="small">
              {humanize(k)}: {typeof v === 'object' ? JSON.stringify(v) : String(v)}
            </Text>
          ))}
        </Card>
      ) : null}
      {ev.refType === 'approval' && ev.refId ? <Button label="Open approval" icon="shield-checkmark" onPress={() => router.push(`/approval/${encodeURIComponent(ev.refId!)}`)} /> : null}
      {ev.refType === 'message' ? <Button label="Open chat" icon="chatbubbles" onPress={() => router.push('/chat')} /> : null}
      {ev.refType === 'agent' && ev.team ? <Button label="Open team" icon="people" onPress={() => router.push(`/team/${ev.team}`)} /> : null}
    </Screen>
  );
}
