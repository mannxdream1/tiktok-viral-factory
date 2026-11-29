# MmannXdream Control Center (mobile app)

The phone app for the MmannXdream agent system. It talks to the Control Center server in `../server` through the API in `../CONTRACT.md`. With it you can:

- **Inbox:** urgent items, updates and reports, with unread markers.
- **Approvals:** see exactly what an agent wants to do, why, what should happen and what could go wrong. Approve, reject, request a revision or cancel. A high-risk approval opens its own confirmation screen: you type `CONFIRM`, then pass Face ID, fingerprint or your passcode.
- **Chat:** send instructions to MmannXdream and the teams. Messages you write offline are queued and sent when you reconnect.
- **Teams:** all 27 agents (Core, Studio, Tech) with their status. You can enable or disable each agent, and each team has a workspace with its approval queue and recent activity.
- **Activity log:** search and filter the full history.
- **Control:** the Emergency Stop pauses every agent, and Resume starts them again. A red banner shows on every screen while agents are paused.
- **Settings:** server, signed-in devices (with remote logout), app lock, theme, notifications, history export and a privacy note.

Stack: Expo SDK 58 (managed workflow), React Native 0.88, TypeScript and expo-router.

## Run it

Requires Node 20 or newer and npm.

```bash
cd control-center/app
npm install
npx expo start            # scan the QR code with Expo Go (iOS/Android) or the camera app
```

**Mock mode** runs the app without a server. An in-memory fake server implements the contract. It comes with seeded events of every severity, 2 pending approvals (one of them high-risk), chat messages and the 27 agents:

```bash
npm run mock              # = EXPO_PUBLIC_MOCK=1 expo start
```

Pair with any 8 letters or digits; `MXDEMO42` is filled in for you. The app shows a "MOCK" tag in mock mode. Settings has a "Simulate offline" switch so you can try the outbox. Mock mode also works in a browser: press `w`, or run `npm run export:web` and serve `dist-web/`.

Expo Go limitations: Expo Go can't receive push notifications (remote push was removed from Expo Go on Android in SDK 53), and on iOS it shows Expo's own Face ID prompt text. For the full experience, use a development build: `npx eas-cli@latest build --profile development`, then install it on your phone and run `npx expo start`.

## Connect to a real server (pairing)

1. Deploy or run the server (`../server`).
2. On the server, create a one-time code: `npm run pair -- --name "My iPhone"`. It prints an 8-character code that expires after 10 minutes.
3. In the app, enter the server URL (for example `https://control.example.com`) and the code, then tap **Pair this device**.
4. The app asks you once whether to allow notifications. It then registers its Expo push token with `POST /v1/push/register`.

If the server rejects the refresh token (for example, the session was revoked from another device or the token was reused), the app signs out and returns to the pairing screen.

## Scripts

| Command | What it does |
|---|---|
| `npm start` / `npm run mock` | Starts the dev server (with a real server / with the fake one) |
| `npm test` | Runs the jest-expo unit tests |
| `npm run typecheck` | Runs `tsc --noEmit` |
| `npm run export:web` | Builds the mock-mode web export into `dist-web/` |
| `npm run screenshots` | Takes phone-size screenshots of `dist-web/` into `docs/screenshots/` (needs Playwright and Chromium installed) |
| `npm run assets` | Regenerates the placeholder icon, splash and favicon (needs Python 3 with Pillow) |

## Project layout

```
src/app/            screens (expo-router): (tabs)/ inbox, approvals, chat, teams, more;
                    approval/[id] (+ /confirm), event/[id], team/[team], activity, control, settings, pair, push-intro
src/api/            types.ts (from CONTRACT.md), client.ts (typed client, refresh rotation), mockServer.ts + seed.ts
src/sync/           merge.ts (cursor merge), outbox.ts (offline queue with clientId idempotency)
src/approvals/      decision.ts (decision rules, high-risk gate)
src/state/          app.ts (store and actions), mock.ts
src/services/       push, security (biometrics), runtime (sync loop, auto-lock, notification taps), export
src/components/     UI kit, Screen with app-wide banners, lock screen, toasts
src/theme/          one token set for light and dark
```

## How sync works

- The app keeps the last sync in AsyncStorage and calls `GET /v1/sync?since=<cursor>`. It syncs on launch, when the connection comes back, when a push arrives, on pull-to-refresh, every 60 seconds while it's open, and when it returns to the foreground. Merging is idempotent and the cursor never moves backwards.
- Messages and approval decisions go through an **outbox** that is saved on the device. Each item keeps its `clientId` for life, so replaying an item is idempotent on the server. A message waiting to send shows "Waiting for connection". The outbox stops at the first retryable failure (offline, 5xx or 429). Items the server rejects permanently (4xx) are dropped, and the app shows a toast.
- Agent toggles, the emergency stop and resume are **never queued**. They need a live connection, so they can't fire later by surprise.

## Building for the stores (EAS)

Configuration is in `app.config.ts` and `eas.json`, with three build profiles: `development`, `preview` and `production`.

1. **Change the placeholder identifiers** in `app.config.ts`. `com.mmannxdream.control` is a placeholder. It must be unique to you, and you can't change it after release.
2. `npx eas-cli@latest login`, then `npx eas-cli@latest init`. This creates the EAS project and its `projectId`, which push notifications need.
3. `npx eas-cli@latest build --profile preview --platform android` gives you an installable APK for testing.
4. `npx eas-cli@latest build --profile production --platform all`, then `npx eas-cli@latest submit`.

What you need, plainly:

- **Expo account:** free. The free EAS plan includes a limited number of cloud builds per month, with queueing. Paid plans build faster and include more builds.
- **Apple (iOS App Store or TestFlight):** an Apple Developer Program membership, **US$99 per year**. Individual enrollment needs an Apple ID with two-factor authentication. Organization enrollment also needs a D-U-N-S number. EAS can create the certificates and provisioning profiles for you. You don't need a Mac when you use EAS Build. Apple reviews every App Store release.
- **Google Play:** a Google Play Console developer account, a **one-time US$25** fee, plus identity verification. New personal accounts must run a closed test (at least 12 testers for 14 days) before they can publish to production. Push on Android needs Firebase Cloud Messaging credentials (a free Firebase project) uploaded with `eas credentials`.
- **Push notifications:** the server sends through Expo's push service (free). On iOS, EAS sets up the APNs key for you.
- Store listings need a privacy policy URL, screenshots and a data-safety / App Privacy form. The privacy section below is a good starting point.

The icons and splash screen in `assets/` are simple original placeholders (`npm run assets`). Replace them before you publish.

## Security and privacy

- **Tokens:** the access and refresh tokens are stored only in the OS keystore (iOS Keychain with `WHEN_UNLOCKED_THIS_DEVICE_ONLY`, Android Keystore) through `expo-secure-store`. They are never stored in AsyncStorage. The refresh token rotates on every use. Concurrent 401 responses share one refresh, so the app never reuses an old token (the server treats reuse as theft and revokes the session).
- **App lock:** optional biometric or passcode unlock when the app opens, plus auto-lock after inactivity (15 minutes by default; 1, 5, 15 or 30 minutes, or never). It's on by default when the device has a passcode or biometrics.
- **High-risk approvals and the emergency stop** both need an explicit confirmation and device authentication. For high-risk approvals the confirmation is typing `CONFIRM`; for the emergency stop it's a reason. The server also enforces `confirmHighRisk:true`.
- **Stored on the device:** the cached events, approvals, messages and agents (for offline use), unsent outbox items, read markers and settings, all in AsyncStorage (app-private storage). No passwords, analytics or third-party trackers. Signing out revokes the session and deletes everything.
- **Push payloads** contain only a short title, an event id and a reference. Details are fetched over the authenticated API.
- **No secrets in this repository.** `app.config.ts` holds only public identifiers. Anything that starts with `EXPO_PUBLIC_` is bundled into the app, so never put a secret in one.
- **Web export:** the web export is a development preview of mock mode only. Browsers have no keystore, so on web the tokens live in `sessionStorage`. Don't ship the web build against a real server.

## What can't be verified without a device

Push delivery and notification taps, the Face ID, fingerprint and passcode prompts, the Keychain/Keystore, haptics, and the Android/iOS share sheet all need real devices or development builds. They were type-checked and bundled for Android and iOS (Hermes), but not run here.
