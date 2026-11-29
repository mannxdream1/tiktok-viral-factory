import { Ionicons } from '@expo/vector-icons';
import type React from 'react';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text as RNText,
  StyleSheet,
  Switch,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type ViewStyle,
} from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { MIN_TOUCH, radius, space, type, type Colors } from '../theme/tokens';

export type IconName = ComponentProps<typeof Ionicons>['name'];

type Variant = keyof typeof type;
type Tone = 'default' | 'muted' | 'urgent' | 'ok' | 'warning' | 'info' | 'primary' | 'inverse';

function toneColor(c: Colors, tone: Tone) {
  switch (tone) {
    case 'muted':
      return c.textMuted;
    case 'urgent':
      return c.urgent;
    case 'ok':
      return c.ok;
    case 'warning':
      return c.warning;
    case 'info':
      return c.info;
    case 'primary':
      return c.primary;
    case 'inverse':
      return c.textInverse;
    default:
      return c.text;
  }
}

export function Text({ variant = 'body', tone = 'default', style, ...rest }: TextProps & { variant?: Variant; tone?: Tone }) {
  const { c } = useTheme();
  return <RNText maxFontSizeMultiplier={1.8} {...rest} style={[type[variant], { color: toneColor(c, tone) }, style]} />;
}

export function Card({ children, style, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; accent?: string }) {
  const { c } = useTheme();
  return (
    <View
      style={[
        { backgroundColor: c.surface, borderRadius: radius.md, borderWidth: 1, borderColor: c.border, padding: space.lg, overflow: 'hidden' },
        accent ? { borderLeftWidth: 5, borderLeftColor: accent } : null,
        style,
      ]}
    >
      {children}
    </View>
  );
}

type ButtonKind = 'primary' | 'secondary' | 'danger' | 'ghost' | 'ok';

export function Button({
  label,
  onPress,
  kind = 'primary',
  icon,
  disabled,
  loading,
  accessibilityHint,
  style,
  testID,
}: {
  label: string;
  onPress: () => void;
  kind?: ButtonKind;
  icon?: IconName;
  disabled?: boolean;
  loading?: boolean;
  accessibilityHint?: string;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}) {
  const { c } = useTheme();
  const palette: Record<ButtonKind, { bg: string; fg: string; border: string }> = {
    primary: { bg: c.primary, fg: c.onPrimary, border: c.primary },
    secondary: { bg: c.surfaceAlt, fg: c.text, border: c.border },
    danger: { bg: c.urgent, fg: c.textInverse, border: c.urgent },
    ok: { bg: c.ok, fg: c.textInverse, border: c.ok },
    ghost: { bg: 'transparent', fg: c.primary, border: 'transparent' },
  };
  const p = palette[kind];
  const off = disabled || loading;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={accessibilityHint}
      accessibilityState={{ disabled: !!off, busy: !!loading }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor: p.bg, borderColor: p.border, opacity: off ? 0.5 : pressed ? 0.85 : 1 },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={p.fg} /> : icon ? <Ionicons name={icon} size={20} color={p.fg} /> : null}
      <RNText maxFontSizeMultiplier={1.6} style={[type.h3, { color: p.fg, textAlign: 'center', flexShrink: 1 }]}>
        {label}
      </RNText>
    </Pressable>
  );
}

export function Pill({ label, color, bg, icon }: { label: string; color: string; bg?: string; icon?: IconName }) {
  return (
    <View style={[styles.pill, { backgroundColor: bg ?? 'transparent', borderColor: color }]}>
      {icon ? <Ionicons name={icon} size={13} color={color} /> : null}
      <RNText maxFontSizeMultiplier={1.5} style={[type.caption, { color }]}>
        {label}
      </RNText>
    </View>
  );
}

export function Row({ children, style, gap = space.sm }: { children: ReactNode; style?: StyleProp<ViewStyle>; gap?: number }) {
  return <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>;
}

export function Field({ label, hint, error, ...input }: TextInputProps & { label: string; hint?: string; error?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text variant="small" style={{ fontWeight: '600' }}>
        {label}
      </Text>
      <TextInput
        placeholderTextColor={c.textMuted}
        accessibilityLabel={label}
        accessibilityHint={hint}
        maxFontSizeMultiplier={1.6}
        {...input}
        style={[
          type.body,
          {
            color: c.text,
            backgroundColor: c.surfaceAlt,
            borderColor: error ? c.urgent : c.border,
            borderWidth: 1,
            borderRadius: radius.sm,
            paddingHorizontal: space.md,
            paddingVertical: space.md,
            minHeight: MIN_TOUCH + 4,
          },
          input.multiline ? { minHeight: 96, textAlignVertical: 'top' } : null,
          input.style,
        ]}
      />
      {error ? (
        <Text variant="small" tone="urgent" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : hint ? (
        <Text variant="small" tone="muted">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}

/** Switch with readable thumbs in both themes (react-native-web needs activeThumbColor too). */
export function ThemedSwitch(props: React.ComponentProps<typeof Switch> & { onColor?: string }) {
  const { c } = useTheme();
  const { onColor, ...rest } = props;
  const web = { activeThumbColor: '#FFFFFF', activeTrackColor: onColor ?? c.primary } as object;
  return <Switch trackColor={{ true: onColor ?? c.primary, false: c.border }} thumbColor="#FFFFFF" ios_backgroundColor={c.border} {...web} {...rest} />;
}

export function ToggleRow({ label, hint, value, onChange, disabled }: { label: string; hint?: string; value: boolean; onChange: (v: boolean) => void; disabled?: boolean }) {
  return (
    <Row style={{ minHeight: MIN_TOUCH + 8, justifyContent: 'space-between' }} gap={space.md}>
      <View style={{ flex: 1 }}>
        <Text variant="body">{label}</Text>
        {hint ? (
          <Text variant="small" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      <ThemedSwitch value={value} onValueChange={onChange} disabled={disabled} accessibilityLabel={label} />
    </Row>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; count?: number; icon?: IconName }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="tablist" accessibilityLabel={label} style={[styles.segment, { backgroundColor: c.surfaceAlt, borderColor: c.border }]}>
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            accessibilityLabel={`${o.label}${o.count ? `, ${o.count} unread` : ''}`}
            style={[styles.segmentItem, active && { backgroundColor: c.surface, borderColor: c.border }]}
          >
            {o.icon ? <Ionicons name={o.icon} size={16} color={active ? c.text : c.textMuted} /> : null}
            <RNText maxFontSizeMultiplier={1.4} numberOfLines={1} style={[type.small, { color: active ? c.text : c.textMuted, fontWeight: active ? '700' : '500' }]}>
              {o.label}
            </RNText>
            {o.count ? (
              <View style={[styles.count, { backgroundColor: active ? c.primary : c.border }]}>
                <RNText style={[type.caption, { color: active ? c.onPrimary : c.text }]}>{o.count}</RNText>
              </View>
            ) : null}
          </Pressable>
        );
      })}
    </View>
  );
}

export function EmptyState({ icon, title, body }: { icon: IconName; title: string; body?: string }) {
  const { c } = useTheme();
  return (
    <View style={{ alignItems: 'center', padding: space.xxl, gap: space.sm }}>
      <Ionicons name={icon} size={36} color={c.textMuted} />
      <Text variant="h3">{title}</Text>
      {body ? (
        <Text tone="muted" style={{ textAlign: 'center' }}>
          {body}
        </Text>
      ) : null}
    </View>
  );
}

export function SectionTitle({ children, right }: { children: string; right?: ReactNode }) {
  return (
    <Row style={{ justifyContent: 'space-between', marginTop: space.lg, marginBottom: space.sm }}>
      <Text variant="caption" tone="muted" accessibilityRole="header" style={{ textTransform: 'uppercase' }}>
        {children}
      </Text>
      {right}
    </Row>
  );
}

export function ConfirmDialog({
  visible,
  title,
  body,
  confirmLabel,
  confirmKind = 'primary',
  onConfirm,
  onCancel,
  busy,
  children,
}: {
  visible: boolean;
  title: string;
  body?: string;
  confirmLabel: string;
  confirmKind?: ButtonKind;
  onConfirm: () => void;
  onCancel: () => void;
  busy?: boolean;
  children?: ReactNode;
}) {
  const { c } = useTheme();
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View style={[styles.overlay, { backgroundColor: c.overlay }]}>
        <View accessibilityViewIsModal style={[styles.dialog, { backgroundColor: c.surface, borderColor: c.border }]}>
          <Text variant="h2" accessibilityRole="header">
            {title}
          </Text>
          {body ? <Text tone="muted">{body}</Text> : null}
          {children}
          <View style={{ gap: space.sm, marginTop: space.sm }}>
            <Button label={confirmLabel} kind={confirmKind} onPress={onConfirm} loading={busy} />
            <Button label="Cancel" kind="secondary" onPress={onCancel} disabled={busy} />
          </View>
        </View>
      </View>
    </Modal>
  );
}

export function ListItem({ icon, label, hint, onPress, right, iconColor }: { icon: IconName; label: string; hint?: string; onPress: () => void; right?: ReactNode; iconColor?: string }) {
  const { c } = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={hint}
      style={({ pressed }) => [styles.listItem, { backgroundColor: pressed ? c.surfaceAlt : c.surface, borderColor: c.border }]}
    >
      <Ionicons name={icon} size={22} color={iconColor ?? c.primary} />
      <View style={{ flex: 1 }}>
        <Text variant="h3">{label}</Text>
        {hint ? (
          <Text variant="small" tone="muted">
            {hint}
          </Text>
        ) : null}
      </View>
      {right}
      <Ionicons name="chevron-forward" size={20} color={c.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: 50,
    borderRadius: radius.md,
    borderWidth: 1,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: space.sm,
  },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 4, borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: 8, paddingVertical: 3, alignSelf: 'flex-start' },
  segment: { flexDirection: 'row', borderRadius: radius.md, borderWidth: 1, padding: 3, gap: 3 },
  segmentItem: {
    flex: 1,
    minHeight: MIN_TOUCH,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderRadius: radius.sm,
    borderWidth: 1,
    borderColor: 'transparent',
    paddingHorizontal: 4,
  },
  count: { minWidth: 20, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 5 },
  overlay: { flex: 1, justifyContent: 'center', padding: space.xl },
  dialog: { borderRadius: radius.lg, borderWidth: 1, padding: space.xl, gap: space.md, maxWidth: 480, width: '100%', alignSelf: 'center' },
  listItem: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 60, paddingHorizontal: space.lg, paddingVertical: space.md, borderWidth: 1, borderRadius: radius.md },
});
