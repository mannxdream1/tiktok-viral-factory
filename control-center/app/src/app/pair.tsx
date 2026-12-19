import { useState } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiError } from '../api/client';
import { BrandMark } from '../components/Brand';
import { Button, Card, Field, Text } from '../components/ui';
import { messageForError, pairDevice } from '../state/app';
import { IS_MOCK, MOCK_PAIRING_CODE, MOCK_SERVER_URL } from '../state/mock';
import { useTheme } from '../theme/ThemeProvider';
import { space } from '../theme/tokens';

export default function PairScreen() {
  const { c } = useTheme();
  const insets = useSafeAreaInsets();
  const [url, setUrl] = useState(IS_MOCK ? MOCK_SERVER_URL : '');
  const [code, setCode] = useState(IS_MOCK ? MOCK_PAIRING_CODE : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cleanCode = code.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  const valid = url.trim().length > 3 && cleanCode.length === 8;

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await pairDevice(url, cleanCode);
    } catch (e) {
      if (e instanceof ApiError && e.status === 429) setError('Too many attempts. Wait 10 minutes and try again.');
      else if (e instanceof ApiError && (e.status === 400 || e.status === 401 || e.status === 404))
        setError('That code is wrong or expired. Codes work once and last 10 minutes; create a new one on the server.');
      else setError(messageForError(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1, backgroundColor: c.bg }}>
      <ScrollView contentContainerStyle={{ padding: space.xl, paddingTop: insets.top + space.xxl, gap: space.lg }} keyboardShouldPersistTaps="handled">
        <BrandMark />
        <View style={{ gap: space.xs }}>
          <Text variant="title" accessibilityRole="header">
            MmannXdream Control Center
          </Text>
          <Text tone="muted">Pair this phone with your server to approve agent actions, chat with the teams and stop everything in an emergency.</Text>
        </View>
        <Card style={{ gap: space.sm }}>
          <Text variant="h3">How to get a code</Text>
          <Text variant="small" tone="muted">
            On the server run{'  '}
            <Text variant="small" style={{ fontFamily: Platform.select({ ios: 'Menlo', default: 'monospace' }) }}>
              npm run pair -- --name "My iPhone"
            </Text>
            {'  '}and enter the 8-character code it prints. Codes work once and expire after 10 minutes.
          </Text>
        </Card>
        <Field
          label="Server URL"
          value={url}
          onChangeText={setUrl}
          placeholder="https://control.example.com"
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="url"
          textContentType="URL"
        />
        <Field
          label="Pairing code"
          value={code}
          onChangeText={setCode}
          placeholder="ABCD1234"
          autoCapitalize="characters"
          autoCorrect={false}
          maxLength={9}
          hint={IS_MOCK ? `Mock mode: ${MOCK_PAIRING_CODE} (any 8 letters/digits work).` : '8 letters or digits'}
          style={{ letterSpacing: 4, fontWeight: '700' }}
          error={error ?? undefined}
          onSubmitEditing={() => valid && void submit()}
        />
        <Button label="Pair this device" icon="link" onPress={submit} disabled={!valid} loading={busy} />
        <Text variant="small" tone="muted">
          Your tokens are kept in the phone's secure keystore. Nothing is sent anywhere except the server you enter.
        </Text>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
