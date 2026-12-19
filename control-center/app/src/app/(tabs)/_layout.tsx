import { Ionicons } from '@expo/vector-icons';
import type { ColorValue } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';
import { useApp } from '../../state/app';
import { useTheme } from '../../theme/ThemeProvider';

type IconName = React.ComponentProps<typeof Ionicons>['name'];
const icon =
  (name: IconName, active: IconName) =>
  ({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) => <Ionicons name={focused ? active : name} color={color as string} size={size} />;

export default function TabsLayout() {
  const { c } = useTheme();
  const pending = useApp((s) => s.cache.approvals.filter((a) => a.status === 'pending').length);
  const unreadUrgent = useApp((s) => s.cache.events.filter((e) => e.severity === 'urgent' && !s.readIds[e.id]).length);
  const paused = useApp((s) => s.cache.control.paused);
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: c.primary,
        tabBarInactiveTintColor: c.textMuted,
        tabBarStyle: { backgroundColor: c.surface, borderTopColor: c.border, minHeight: 60 },
        tabBarLabelStyle: { fontSize: 12, fontWeight: '600' },
        tabBarBadgeStyle: { backgroundColor: c.urgent, color: c.textInverse, fontWeight: '700' },
        sceneStyle: { backgroundColor: c.bg },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Inbox',
          tabBarIcon: icon('file-tray-outline', 'file-tray'),
          tabBarBadge: unreadUrgent || undefined,
          tabBarAccessibilityLabel: `Inbox${unreadUrgent ? `, ${unreadUrgent} urgent unread` : ''}`,
        }}
      />
      <Tabs.Screen
        name="approvals"
        options={{
          title: 'Approvals',
          tabBarIcon: icon('shield-checkmark-outline', 'shield-checkmark'),
          tabBarBadge: pending || undefined,
          tabBarAccessibilityLabel: `Approvals${pending ? `, ${pending} pending` : ''}`,
        }}
      />
      <Tabs.Screen name="chat" options={{ title: 'Chat', tabBarIcon: icon('chatbubbles-outline', 'chatbubbles') }} />
      <Tabs.Screen name="teams" options={{ title: 'Teams', tabBarIcon: icon('people-outline', 'people') }} />
      <Tabs.Screen
        name="more"
        options={{
          title: 'More',
          tabBarIcon: icon('ellipsis-horizontal-circle-outline', 'ellipsis-horizontal-circle'),
          tabBarBadge: paused ? '!' : undefined,
          tabBarAccessibilityLabel: paused ? 'More, agents paused' : 'More',
        }}
      />
    </Tabs>
  );
}
