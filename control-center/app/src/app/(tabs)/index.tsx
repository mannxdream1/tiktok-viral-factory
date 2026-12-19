import { router } from 'expo-router';
import { useMemo, useState } from 'react';
import { FlatList, Pressable, RefreshControl, View } from 'react-native';
import type { Severity } from '../../api/types';
import { EventRow } from '../../components/domain';
import { Screen } from '../../components/Screen';
import { EmptyState, Segmented, Text } from '../../components/ui';
import { hrefFor } from '../../services/push';
import { markRead, syncNow, useApp } from '../../state/app';
import { useTheme } from '../../theme/ThemeProvider';
import { MIN_TOUCH, space } from '../../theme/tokens';

const TABS: { value: Severity; label: string; icon: 'alert-circle' | 'sync-circle' | 'document-text' }[] = [
  { value: 'urgent', label: 'Urgent', icon: 'alert-circle' },
  { value: 'update', label: 'Updates', icon: 'sync-circle' },
  { value: 'report', label: 'Reports', icon: 'document-text' },
];

export default function Inbox() {
  const { c } = useTheme();
  const [tab, setTab] = useState<Severity>('urgent');
  const events = useApp((s) => s.cache.events);
  const readIds = useApp((s) => s.readIds);
  const syncing = useApp((s) => s.syncing);

  const list = useMemo(() => events.filter((e) => e.severity === tab).slice().reverse(), [events, tab]);
  const unread = (sev: Severity) => events.filter((e) => e.severity === sev && !readIds[e.id]).length;
  const unreadHere = list.filter((e) => !readIds[e.id]).map((e) => e.id);

  return (
    <Screen
      title="Inbox"
      scroll={false}
      right={
        unreadHere.length ? (
          <Pressable onPress={() => markRead(unreadHere)} accessibilityRole="button" accessibilityLabel="Mark all as read" style={{ minHeight: MIN_TOUCH, justifyContent: 'center', paddingHorizontal: space.sm }}>
            <Text variant="small" tone="primary" style={{ fontWeight: '700' }}>
              Mark all read
            </Text>
          </Pressable>
        ) : null
      }
    >
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <Segmented label="Inbox categories" value={tab} onChange={setTab} options={TABS.map((t) => ({ ...t, count: unread(t.value) }))} />
      </View>
      <FlatList
        data={list}
        keyExtractor={(e) => e.id}
        contentContainerStyle={{ padding: space.lg, paddingTop: space.xs, gap: space.sm, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={syncing} onRefresh={() => void syncNow()} tintColor={c.primary} />}
        renderItem={({ item }) => (
          <EventRow
            ev={item}
            unread={!readIds[item.id]}
            onPress={() => {
              markRead([item.id]);
              const href = hrefFor({ eventId: item.id, refType: item.refType, refId: item.refId });
              if (href) router.push(href as never);
            }}
          />
        )}
        ListEmptyComponent={<EmptyState icon="checkmark-done-circle" title="All clear" body={`No ${TABS.find((t) => t.value === tab)!.label.toLowerCase()} right now. Pull down to refresh.`} />}
      />
    </Screen>
  );
}
