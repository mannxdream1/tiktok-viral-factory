import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { Pressable, RefreshControl, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { timeAgo } from '../lib/format';
import { syncNow, useApp } from '../state/app';
import { IS_MOCK } from '../state/mock';
import { useTheme } from '../theme/ThemeProvider';
import { MIN_TOUCH, space } from '../theme/tokens';
import { Row, Text } from './ui';

/** App-wide status: emergency stop (paused) and offline. Shown on every screen. */
export function StatusBanners() {
  const { c } = useTheme();
  const control = useApp((s) => s.cache.control);
  const online = useApp((s) => s.online);
  const syncedAt = useApp((s) => s.cache.syncedAt);
  const queued = useApp((s) => s.outbox.length);
  return (
    <View>
      {control.paused ? (
        <Pressable
          onPress={() => router.push('/control')}
          accessibilityRole="button"
          accessibilityLabel={`All agents are paused. ${control.reason ?? ''}. Open Control to resume.`}
          style={{ backgroundColor: c.urgent, paddingHorizontal: space.lg, paddingVertical: space.sm, minHeight: MIN_TOUCH, justifyContent: 'center' }}
        >
          <Row>
            <Ionicons name="hand-left" size={18} color={c.textInverse} />
            <View style={{ flex: 1 }}>
              <Text variant="small" tone="inverse" style={{ fontWeight: '700' }}>
                EMERGENCY STOP: all agents paused
              </Text>
              {control.reason ? (
                <Text variant="small" tone="inverse" numberOfLines={1}>
                  {control.reason}
                </Text>
              ) : null}
            </View>
            <Ionicons name="chevron-forward" size={18} color={c.textInverse} />
          </Row>
        </Pressable>
      ) : null}
      {!online ? (
        <View
          accessibilityRole="alert"
          style={{ backgroundColor: c.warningBg, borderBottomWidth: 1, borderColor: c.warning, paddingHorizontal: space.lg, paddingVertical: space.sm }}
        >
          <Row>
            <Ionicons name="cloud-offline" size={18} color={c.warning} />
            <Text variant="small" style={{ flex: 1 }}>
              Offline. Showing data from {syncedAt ? timeAgo(syncedAt) : 'the last sync'}.
              {queued ? ` ${queued} waiting to send.` : ''}
            </Text>
          </Row>
        </View>
      ) : null}
    </View>
  );
}

export function Header({ title, back, right, subtitle }: { title: string; back?: boolean; right?: ReactNode; subtitle?: string }) {
  const { c } = useTheme();
  return (
    <Row style={{ paddingHorizontal: space.lg, paddingTop: space.sm, paddingBottom: space.sm, minHeight: 56 }} gap={space.xs}>
      {back ? (
        <Pressable
          onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
          accessibilityRole="button"
          accessibilityLabel="Back"
          hitSlop={8}
          style={{ width: MIN_TOUCH, height: MIN_TOUCH, alignItems: 'center', justifyContent: 'center', marginLeft: -space.md }}
        >
          <Ionicons name="chevron-back" size={26} color={c.primary} />
        </Pressable>
      ) : null}
      <View style={{ flex: 1 }}>
        <Text variant={back ? 'h2' : 'title'} accessibilityRole="header" numberOfLines={2}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="small" tone="muted">
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right}
      {IS_MOCK && !back ? (
        <View accessible accessibilityLabel="Mock mode" style={{ borderWidth: 1, borderColor: c.core, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 2 }}>
          <Text variant="caption" style={{ color: c.core }}>
            MOCK
          </Text>
        </View>
      ) : null}
    </Row>
  );
}

export function Screen({
  title,
  subtitle,
  back,
  right,
  children,
  scroll = true,
  refreshable,
  footer,
}: {
  title: string;
  subtitle?: string;
  back?: boolean;
  right?: ReactNode;
  children: ReactNode;
  scroll?: boolean;
  refreshable?: boolean;
  footer?: ReactNode;
}) {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const syncing = useApp((s) => s.syncing);
  return (
    <View style={{ flex: 1, backgroundColor: c.bg, paddingTop: insets.top }}>
      <StatusBanners />
      <Header title={title} subtitle={subtitle} back={back} right={right} />
      {scroll ? (
        <ScrollView
          contentContainerStyle={{ padding: space.lg, paddingTop: space.xs, paddingBottom: space.xxl + (back ? insets.bottom : 0), gap: space.md }}
          keyboardShouldPersistTaps="handled"
          refreshControl={refreshable ? <RefreshControl refreshing={syncing} onRefresh={() => void syncNow()} tintColor={c.primary} /> : undefined}
        >
          {children}
        </ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer}
    </View>
  );
}
