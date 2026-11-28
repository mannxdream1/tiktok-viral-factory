import { router } from 'expo-router';
import { Pressable } from 'react-native';
import type { Team } from '../../api/types';
import { AgentRow, TEAM_INFO, useAgentToggle } from '../../components/agents';
import { TeamPill } from '../../components/domain';
import { Screen } from '../../components/Screen';
import { Card, Row, Text } from '../../components/ui';
import { useApp } from '../../state/app';
import { useTheme } from '../../theme/ThemeProvider';
import { MIN_TOUCH, space, teamColor } from '../../theme/tokens';

export default function Teams() {
  const { c } = useTheme();
  const agents = useApp((s) => s.cache.agents);
  const { ask, dialog } = useAgentToggle();
  const enabled = agents.filter((a) => a.enabled).length;
  return (
    <Screen title="Teams" subtitle={`${agents.length} agents · ${enabled} enabled`} refreshable>
      {(['core', 'studio', 'tech'] as Team[]).map((t) => {
        const list = agents.filter((a) => a.team === t);
        const color = teamColor(c, t);
        return (
          <Card key={t} accent={color} style={{ paddingBottom: space.xs }}>
            <Pressable
              onPress={() => router.push(`/team/${t}`)}
              accessibilityRole="button"
              accessibilityLabel={`${TEAM_INFO[t].title} team, ${list.length} agents. Open workspace`}
              style={{ minHeight: MIN_TOUCH, paddingBottom: space.sm }}
            >
              <Row style={{ justifyContent: 'space-between' }}>
                <Row>
                  <TeamPill team={t} />
                  <Text variant="small" tone="muted">
                    {list.filter((a) => a.enabled).length}/{list.length} enabled
                  </Text>
                </Row>
                <Text variant="small" tone="primary" style={{ fontWeight: '700' }}>
                  Workspace ›
                </Text>
              </Row>
              <Text variant="small" tone="muted" style={{ marginTop: space.xs }}>
                {TEAM_INFO[t].blurb}
              </Text>
            </Pressable>
            {list.map((a) => (
              <AgentRow key={a.id} agent={a} onToggle={ask} />
            ))}
          </Card>
        );
      })}
      {dialog}
    </Screen>
  );
}
