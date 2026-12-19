import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { authenticateOwner } from '../services/security';
import { noteActivity } from '../services/useAppRuntime';
import { logout, setLocked } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';
import { BrandMark } from './Brand';
import { Button, Text } from './ui';

/** Full-screen overlay; navigation underneath is kept so the owner returns to where they were. */
export function LockScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const unlock = async () => {
    setBusy(true);
    setError(null);
    const r = await authenticateOwner('Unlock Control Center');
    setBusy(false);
    if (r.ok) {
      noteActivity();
      setLocked(false);
    } else setError('Not verified. Try again.');
  };

  useEffect(() => {
    void unlock();
  }, []);

  return (
    <View
      accessibilityViewIsModal
      style={{ position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: c.bg, paddingTop: insets.top + 80, paddingHorizontal: space.xl, alignItems: 'center', gap: space.lg }}
    >
      <BrandMark size={80} />
      <Text variant="title" accessibilityRole="header">
        Locked
      </Text>
      <Text tone="muted" style={{ textAlign: 'center' }}>
        Control Center locks itself after inactivity. Verify it's you with Face ID, fingerprint or your device passcode.
      </Text>
      {error ? (
        <Text tone="urgent" accessibilityLiveRegion="polite">
          {error}
        </Text>
      ) : null}
      <View style={{ alignSelf: 'stretch', gap: space.sm, marginTop: space.lg }}>
        <Button label="Unlock" icon="finger-print" onPress={unlock} loading={busy} />
        <Button label="Sign out of this device" kind="ghost" onPress={() => void logout()} />
      </View>
    </View>
  );
}
