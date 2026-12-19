import { router } from 'expo-router';
import { Screen } from '../../components/Screen';
import { ListItem, Pill, Text } from '../../components/ui';
import { useApp } from '../../state/app';
import { useTheme } from '../../theme/ThemeProvider';

export default function More() {
  const { c } = useTheme();
  const paused = useApp((s) => s.cache.control.paused);
  const serverUrl = useApp((s) => s.serverUrl);
  const role = useApp((s) => s.user?.role);
  return (
    <Screen title="More">
      <ListItem icon="time" label="Activity log" hint="Search and filter the full history" onPress={() => router.push('/activity')} />
      <ListItem
        icon="hand-left"
        iconColor={c.urgent}
        label="Control"
        hint={paused ? 'Agents are paused' : 'Emergency stop and resume'}
        onPress={() => router.push('/control')}
        right={paused ? <Pill label="PAUSED" color={c.urgent} icon="pause" /> : <Pill label="RUNNING" color={c.ok} icon="play" />}
      />
      <ListItem icon="settings" label="Settings" hint="Server, sessions, security, notifications" onPress={() => router.push('/settings')} />
      <Text variant="small" tone="muted" style={{ marginTop: 8 }}>
        Connected to {serverUrl} as {role ?? 'owner'}.
      </Text>
    </Screen>
  );
}
