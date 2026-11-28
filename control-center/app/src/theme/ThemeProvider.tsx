import { createContext, useContext, type ReactNode } from 'react';
import { useColorScheme } from 'react-native';
import { useApp } from '../state/app';
import { colors, type Colors, type Scheme } from './tokens';

interface ThemeValue {
  scheme: Scheme;
  c: Colors;
}
const Ctx = createContext<ThemeValue>({ scheme: 'dark', c: colors.dark });

export function ThemeProvider({ children }: { children: ReactNode }) {
  const system = useColorScheme();
  const pref = useApp((s) => s.settings.theme);
  const scheme: Scheme = pref === 'system' ? (system === 'light' ? 'light' : 'dark') : pref;
  return <Ctx.Provider value={{ scheme, c: colors[scheme] }}>{children}</Ctx.Provider>;
}

export const useTheme = () => useContext(Ctx);
