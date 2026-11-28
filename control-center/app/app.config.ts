import type { ExpoConfig } from 'expo/config';

// ─────────────────────────────────────────────────────────────────────────────
// CHANGE BEFORE YOUR FIRST STORE BUILD:
//   BUNDLE_ID   - placeholder. Must be unique and owned by you in App Store
//                 Connect / Google Play Console. It cannot change after release.
//   EAS project - run `npx eas-cli@latest init`; it writes the real projectId.
// No secrets belong in this file: it is bundled into the app.
// ─────────────────────────────────────────────────────────────────────────────
const BUNDLE_ID = process.env.APP_BUNDLE_ID ?? 'com.mmannxdream.control'; // <- CHANGE ME
const EAS_PROJECT_ID = process.env.EAS_PROJECT_ID ?? 'REPLACE_WITH_EAS_PROJECT_ID'; // <- set by `eas init`

const config: ExpoConfig = {
  name: 'MX Control Center',
  slug: 'mmannxdream-control-center',
  version: '1.0.0',
  scheme: 'mmannxdream',
  orientation: 'portrait',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  backgroundColor: '#070914',
  ios: {
    bundleIdentifier: BUNDLE_ID,
    supportsTablet: true,
    buildNumber: '1',
    infoPlist: {
      NSFaceIDUsageDescription: 'Face ID protects the app and confirms high-risk approvals and the emergency stop.',
      ITSAppUsesNonExemptEncryption: false,
    },
  },
  android: {
    package: BUNDLE_ID,
    versionCode: 1,
    adaptiveIcon: {
      backgroundColor: '#070914',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
    permissions: ['USE_BIOMETRIC', 'USE_FINGERPRINT', 'POST_NOTIFICATIONS'],
  },
  web: {
    favicon: './assets/favicon.png',
    output: 'single',
  },
  plugins: [
    'expo-router',
    ['expo-secure-store', { faceIDPermission: 'Face ID protects your Control Center session.' }],
    ['expo-local-authentication', { faceIDPermission: 'Face ID confirms high-risk approvals and the emergency stop.' }],
    ['expo-notifications', { icon: './assets/notification-icon.png', color: '#F2A93B' }],
    'expo-sharing',
    [
      'expo-splash-screen',
      {
        image: './assets/splash-icon.png',
        imageWidth: 200,
        resizeMode: 'contain',
        backgroundColor: '#070914',
      },
    ],
  ],
  experiments: { typedRoutes: false },
  extra: {
    eas: { projectId: EAS_PROJECT_ID },
  },
};

export default config;
