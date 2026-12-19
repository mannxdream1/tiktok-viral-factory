/**
 * One token set, two schemes. Brand accents (core/studio/tech) are kept separate from
 * semantic colors (urgent/warning/ok/info) so status is never confused with team identity.
 * All text/background pairs below were chosen for WCAG AA (>= 4.5:1 for body text).
 */
export type Scheme = 'light' | 'dark';

const palette = {
  ink950: '#070914',
  ink900: '#0C0F21',
  ink850: '#121633',
  ink800: '#1A1F45',
  ink700: '#2A3066',
  indigo600: '#3A3FB8',
  indigo400: '#8E95FF',
  amber500: '#F2A93B',
  amber700: '#9A5B00',
  rose500: '#F06C8B',
  rose700: '#B4234A',
  cyan400: '#45D4E8',
  cyan700: '#00758A',
  red500: '#FF6B6B',
  red700: '#C21F2B',
  orange500: '#FFB547',
  orange700: '#8F4E00',
  green400: '#4ADE9A',
  green700: '#14794A',
  blue400: '#7CB8FF',
  blue700: '#1F5FB8',
};

export interface Colors {
  bg: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  text: string;
  textMuted: string;
  textInverse: string;
  primary: string;
  onPrimary: string;
  core: string;
  studio: string;
  tech: string;
  onAccent: string;
  urgent: string;
  urgentBg: string;
  warning: string;
  warningBg: string;
  ok: string;
  okBg: string;
  info: string;
  infoBg: string;
  neutralBg: string;
  focus: string;
  overlay: string;
}

export const colors: Record<Scheme, Colors> = {
  dark: {
    bg: palette.ink950,
    surface: palette.ink900,
    surfaceAlt: palette.ink850,
    border: palette.ink700,
    text: '#EEF0FF',
    textMuted: '#A9AED6',
    textInverse: palette.ink950,
    primary: palette.indigo400,
    onPrimary: palette.ink950,
    core: palette.amber500,
    studio: palette.rose500,
    tech: palette.cyan400,
    onAccent: palette.ink950,
    urgent: palette.red500,
    urgentBg: '#3A1420',
    warning: palette.orange500,
    warningBg: '#3A2A0E',
    ok: palette.green400,
    okBg: '#0F3324',
    info: palette.blue400,
    infoBg: '#14264A',
    neutralBg: palette.ink800,
    focus: palette.amber500,
    overlay: 'rgba(3,4,12,0.72)',
  },
  light: {
    bg: '#F4F5FB',
    surface: '#FFFFFF',
    surfaceAlt: '#ECEEF8',
    border: '#D3D6EA',
    text: '#11132B',
    textMuted: '#4A4E70',
    textInverse: '#FFFFFF',
    primary: palette.indigo600,
    onPrimary: '#FFFFFF',
    core: palette.amber700,
    studio: palette.rose700,
    tech: palette.cyan700,
    onAccent: '#FFFFFF',
    urgent: palette.red700,
    urgentBg: '#FDE8EA',
    warning: palette.orange700,
    warningBg: '#FFF1DC',
    ok: palette.green700,
    okBg: '#E3F6EC',
    info: palette.blue700,
    infoBg: '#E5EEFC',
    neutralBg: '#E6E8F3',
    focus: palette.indigo600,
    overlay: 'rgba(17,19,43,0.5)',
  },
};

export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;
export const radius = { sm: 8, md: 12, lg: 16, pill: 999 } as const;
export const type = {
  title: { fontSize: 28, fontWeight: '700' as const, lineHeight: 34 },
  h2: { fontSize: 20, fontWeight: '700' as const, lineHeight: 26 },
  h3: { fontSize: 17, fontWeight: '600' as const, lineHeight: 22 },
  body: { fontSize: 16, fontWeight: '400' as const, lineHeight: 22 },
  small: { fontSize: 14, fontWeight: '400' as const, lineHeight: 19 },
  caption: { fontSize: 12, fontWeight: '600' as const, lineHeight: 16, letterSpacing: 0.4 },
};
/** Minimum touch target (iOS HIG 44pt; Android 48dp is met by padding on Android-specific controls). */
export const MIN_TOUCH = 44;

export function teamColor(c: Colors, team?: string): string {
  return team === 'studio' ? c.studio : team === 'tech' ? c.tech : team === 'core' ? c.core : c.textMuted;
}
