import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { dismissToast, useApp } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { radius, space } from '../theme/tokens';
import { Text } from './ui';

/** In-app toast for foreground notifications and errors. */
export function ToastHost() {
  const { c } = useTheme();
  const toast = useApp((s) => s.toast);
  const insets = useSafeAreaInsets();
  if (!toast) return null;
  const color = toast.tone === 'urgent' || toast.tone === 'error' ? c.urgent : toast.tone === 'ok' ? c.ok : c.info;
  const icon = toast.tone === 'urgent' ? 'alert-circle' : toast.tone === 'error' ? 'close-circle' : toast.tone === 'ok' ? 'checkmark-circle' : 'notifications';
  return (
    <View pointerEvents="box-none" style={{ position: 'absolute', left: 0, right: 0, top: insets.top + space.sm, paddingHorizontal: space.md }}>
      <Pressable
        accessibilityRole="alert"
        accessibilityLabel={`${toast.title}. ${toast.body ?? ''}${toast.href ? ' Double tap to open.' : ''}`}
        onPress={() => {
          dismissToast();
          if (toast.href) router.push(toast.href as never);
        }}
        style={{ flexDirection: 'row', gap: space.md, alignItems: 'center', backgroundColor: c.surface, borderColor: color, borderWidth: 1, borderLeftWidth: 6, borderRadius: radius.md, padding: space.md, minHeight: 56, shadowColor: '#000', shadowOpacity: 0.3, shadowRadius: 12, elevation: 6 }}
      >
        <Ionicons name={icon} size={24} color={color} />
        <View style={{ flex: 1 }}>
          <Text variant="h3">{toast.title}</Text>
          {toast.body ? (
            <Text variant="small" tone="muted" numberOfLines={2}>
              {toast.body}
            </Text>
          ) : null}
        </View>
      </Pressable>
    </View>
  );
}
