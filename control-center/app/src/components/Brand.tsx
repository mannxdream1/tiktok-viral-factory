import { View } from 'react-native';
import { useTheme } from '../theme/ThemeProvider';
import { Text } from './ui';

/** Simple original mark: an amber "MX" monogram on ink. */
export function BrandMark({ size = 64 }: { size?: number }) {
  const { c } = useTheme();
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel="MmannXdream"
      style={{ width: size, height: size, borderRadius: size * 0.28, backgroundColor: '#0C0F21', borderWidth: 2, borderColor: c.core, alignItems: 'center', justifyContent: 'center' }}
    >
      <Text style={{ color: '#F2A93B', fontSize: size * 0.38, fontWeight: '800', letterSpacing: -1 }} maxFontSizeMultiplier={1}>
        MX
      </Text>
    </View>
  );
}
