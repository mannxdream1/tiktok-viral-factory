import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { Screen } from '../components/Screen';
import { Button, Card, Row, Text } from '../components/ui';
import { registerForPush } from '../services/push';
import { showToast, updateSettings } from '../state/app';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

export default function PushIntro() {
  const { c } = useTheme();
  const [busy, setBusy] = useState(false);
  const done = () => {
    updateSettings({ pushPrompted: true });
    if (router.canGoBack()) router.back();
    else router.replace('/');
  };
  const enable = async () => {
    setBusy(true);
    const r = await registerForPush();
    setBusy(false);
    if (r.status === 'registered') showToast({ title: 'Notifications on', tone: 'ok' });
    else if (r.status === 'denied') showToast({ title: 'Notifications are off', body: 'You can turn them on later in system settings.', tone: 'info' });
    else showToast({ title: 'Push not available', body: r.reason, tone: 'error' });
    done();
  };
  const items: [React.ComponentProps<typeof Ionicons>['name'], string][] = [
    ['shield-checkmark', 'Agents ask for your approval before risky actions.'],
    ['alert-circle', 'Errors and emergency stops reach you right away.'],
    ['lock-closed', 'Notifications show a short title only. Details stay in the app.'],
  ];
  return (
    <Screen title="Stay in the loop" back>
      <Text tone="muted">Allow notifications so urgent things reach you even when the app is closed.</Text>
      <Card style={{ gap: space.md }}>
        {items.map(([icon, text]) => (
          <Row key={text} gap={space.md}>
            <Ionicons name={icon} size={24} color={c.core} />
            <Text style={{ flex: 1 }}>{text}</Text>
          </Row>
        ))}
      </Card>
      <View style={{ gap: space.sm }}>
        <Button label="Turn on notifications" icon="notifications" onPress={enable} loading={busy} />
        <Button label="Not now" kind="ghost" onPress={done} />
      </View>
    </Screen>
  );
}
