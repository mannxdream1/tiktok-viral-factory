import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import * as Device from 'expo-device';
import { ApiClient, ApiError } from '../api/client';
import type { Approval, DecisionRequest, Message, User } from '../api/types';
import { optimisticStatus } from '../approvals/decision';
import { ulid } from '../lib/ids';
import { secureTokenStore } from '../storage/secureTokens';
import { EMPTY_CACHE, mergeMessages, mergeSync, type CacheState } from '../sync/merge';
import { Outbox, type OutboxItem } from '../sync/outbox';
import { createStore, useStore } from './createStore';
import { getMockServer, IS_MOCK } from './mock';

export type ThemePref = 'system' | 'light' | 'dark';

export interface Settings {
  theme: ThemePref;
  /** null = not chosen yet; defaults to on when the device can verify the owner. */
  appLock: boolean | null;
  autoLockMinutes: number; // 0 = never
  notifyUpdates: boolean; // urgent is always on
  pushPrompted: boolean;
}

export interface Toast {
  id: string;
  title: string;
  body?: string;
  tone: 'urgent' | 'info' | 'ok' | 'error';
  href?: string;
}

export interface AppState {
  ready: boolean;
  serverUrl: string | null;
  user: User | null;
  locked: boolean;
  online: boolean;
  syncing: boolean;
  syncError?: string;
  cache: CacheState;
  readIds: Record<string, true>;
  outbox: OutboxItem[];
  settings: Settings;
  toast: Toast | null;
  deviceSecured: boolean;
}

const DEFAULT_SETTINGS: Settings = { theme: 'system', appLock: null, autoLockMinutes: 15, notifyUpdates: true, pushPrompted: false };

const K = {
  session: 'mx.session.v1',
  cache: 'mx.cache.v1',
  read: 'mx.read.v1',
  settings: 'mx.settings.v1',
};

export const app = createStore<AppState>({
  ready: false,
  serverUrl: null,
  user: null,
  locked: false,
  online: true,
  syncing: false,
  cache: EMPTY_CACHE,
  readIds: {},
  outbox: [],
  settings: DEFAULT_SETTINGS,
  toast: null,
  deviceSecured: false,
});

export const useApp = <S>(sel: (s: AppState) => S) => useStore(app, sel);

export const outbox = new Outbox(AsyncStorage);
outbox.subscribe(() => app.set({ outbox: outbox.list() }));

let client: ApiClient | null = null;
export function getClient(): ApiClient | null {
  return client;
}

function makeClient(serverUrl: string): ApiClient {
  return new ApiClient({
    baseUrl: serverUrl,
    tokens: secureTokenStore,
    fetch: IS_MOCK ? getMockServer().fetch : undefined,
    onAuthLost: () => void handleAuthLost(),
  });
}

async function readJSON<T>(key: string): Promise<T | null> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJSON(key: string, v: unknown) {
  return AsyncStorage.setItem(key, JSON.stringify(v)).catch(() => undefined);
}

export function appLockEnabled(s: AppState = app.get()): boolean {
  return s.deviceSecured && (s.settings.appLock ?? true);
}

/** Load everything persisted on the device. Called once from the root layout. */
export async function initApp(deviceSecured: boolean) {
  const [session, cache, readIds, settings, items, tokens] = await Promise.all([
    readJSON<{ serverUrl: string; user: User }>(K.session),
    readJSON<CacheState>(K.cache),
    readJSON<Record<string, true>>(K.read),
    readJSON<Settings>(K.settings),
    outbox.load(),
    secureTokenStore.get(),
  ]);
  const paired = !!session && !!tokens;
  if (paired) client = makeClient(session!.serverUrl);
  const merged: Settings = { ...DEFAULT_SETTINGS, ...(settings ?? {}) };
  app.set({
    ready: true,
    serverUrl: paired ? session!.serverUrl : null,
    user: paired ? session!.user : null,
    cache: paired && cache ? { ...EMPTY_CACHE, ...cache } : EMPTY_CACHE,
    readIds: readIds ?? {},
    outbox: items,
    settings: merged,
    deviceSecured,
    locked: paired && deviceSecured && (merged.appLock ?? true),
  });
}

export async function pairDevice(serverUrl: string, code: string): Promise<void> {
  const c = makeClient(serverUrl);
  const deviceName = Device.deviceName ?? Device.modelName ?? `${Platform.OS} device`;
  const platform = Platform.OS === 'ios' || Platform.OS === 'android' ? Platform.OS : 'web';
  const res = await c.pair(code, deviceName, platform);
  client = c;
  await writeJSON(K.session, { serverUrl: c.baseUrl, user: res.user });
  app.set({ serverUrl: c.baseUrl, user: res.user, cache: EMPTY_CACHE, readIds: {}, locked: false });
  await syncNow();
}

async function wipeLocal() {
  client = null;
  await secureTokenStore.clear().catch(() => undefined);
  await Promise.all([AsyncStorage.multiRemove([K.session, K.cache, K.read]), outbox.clear()]).catch(() => undefined);
  app.set({ serverUrl: null, user: null, cache: EMPTY_CACHE, readIds: {}, outbox: [], locked: false });
}

let authLostHandled = false;
async function handleAuthLost() {
  if (authLostHandled || !app.get().serverUrl) return;
  authLostHandled = true;
  await wipeLocal();
  showToast({ title: 'Session ended', body: 'This device was signed out. Pair it again to continue.', tone: 'error' });
  authLostHandled = false;
}

export async function logout() {
  try {
    await client?.logout();
  } catch {
    /* offline logout still wipes the device */
  }
  await wipeLocal();
}

// ---------- sync ----------

let syncing: Promise<void> | null = null;

/** GET /v1/sync?since=cursor until caught up, persist the cache, then replay the outbox. */
export function syncNow(): Promise<void> {
  if (!client) return Promise.resolve();
  if (!syncing) {
    syncing = (async () => {
      app.set({ syncing: true });
      try {
        let cache = app.get().cache;
        for (let page = 0; page < 20; page++) {
          const res = await client!.sync(cache.cursor, 200);
          const before = cache.cursor;
          cache = mergeSync(cache, res);
          app.set({ cache });
          if ((res.events?.length ?? 0) < 200 || cache.cursor === before) break;
        }
        await writeJSON(K.cache, cache);
        app.set({ syncError: undefined, online: true });
        await flushOutbox();
      } catch (e) {
        const err = e instanceof ApiError ? e : null;
        app.set({ syncError: err?.isNetwork ? 'offline' : (e as Error).message });
      } finally {
        app.set({ syncing: false });
        syncing = null;
      }
    })();
  }
  return syncing;
}

export async function flushOutbox() {
  if (!client || !outbox.list().length) return;
  const res = await outbox.replay(client, {
    onSent: (item, result) => {
      if (item.kind === 'message') applyMessages([result as Message]);
      else applyApproval(result as Approval);
    },
    onRejected: (item, err) =>
      showToast({
        title: item.kind === 'message' ? 'Message not delivered' : 'Decision not applied',
        body: err.message,
        tone: 'error',
      }),
  });
  if (res.sent) void persistCache();
}

function persistCache() {
  return writeJSON(K.cache, app.get().cache);
}

function applyMessages(msgs: Message[]) {
  app.set((s) => ({ cache: { ...s.cache, messages: mergeMessages(s.cache.messages, msgs) } }));
}

export function applyApproval(a: Approval | undefined) {
  if (!a || !a.id) return;
  app.set((s) => ({ cache: { ...s.cache, approvals: [...s.cache.approvals.filter((x) => x.id !== a.id), a] } }));
}

// ---------- writes ----------

export async function sendMessage(text: string, team?: string) {
  const clientId = ulid();
  await outbox.add({ kind: 'message', clientId, text: text.trim(), team });
  if (app.get().online) await flushOutbox().catch(() => undefined);
}

export type DecisionOutcome = { state: 'sent'; approval: Approval } | { state: 'queued' };

/** Decisions go through the outbox so a tap made offline is replayed later with the same clientId. */
export async function submitDecision(approvalId: string, req: DecisionRequest): Promise<DecisionOutcome> {
  await outbox.add({ kind: 'decision', clientId: req.clientId, approvalId, decision: req.decision, note: req.note, confirmHighRisk: req.confirmHighRisk });
  if (!client || !app.get().online) return { state: 'queued' };
  let rejected: ApiError | null = null;
  let sent: Approval | null = null;
  await outbox.replay(client, {
    onSent: (item, result) => {
      if (item.kind === 'decision') applyApproval(result as Approval);
      else applyMessages([result as Message]);
      if (item.clientId === req.clientId) sent = result as Approval;
    },
    onRejected: (item, err) => {
      if (item.clientId === req.clientId) rejected = err;
    },
  });
  if (rejected) throw rejected;
  void persistCache();
  void syncNow();
  return sent ? { state: 'sent', approval: sent } : { state: 'queued' };
}

/** Pending decisions still in the outbox, so lists can show "Decision queued". */
export function queuedDecisionFor(approvalId: string, items: OutboxItem[]) {
  const d = items.find((i) => i.kind === 'decision' && i.approvalId === approvalId);
  return d && d.kind === 'decision' ? { decision: d.decision, status: optimisticStatus(d.decision) } : null;
}

function requireOnline(): ApiClient {
  if (!client) throw new ApiError(401, 'no_session', 'Not paired');
  if (!app.get().online) throw new ApiError(0, 'network', 'You are offline. This action needs a connection.');
  return client;
}

export async function setAgentEnabled(id: string, enabled: boolean) {
  const c = requireOnline();
  await c.setAgentEnabled(id, enabled);
  app.set((s) => ({ cache: { ...s.cache, agents: s.cache.agents.map((a) => (a.id === id ? { ...a, enabled } : a)) } }));
  void syncNow();
}

export async function pauseAll(reason: string) {
  const c = requireOnline();
  const ctl = await c.pause(reason);
  app.set((s) => ({ cache: { ...s.cache, control: ctl && typeof ctl.paused === 'boolean' ? ctl : { paused: true, reason } } }));
  await syncNow();
}

export async function resumeAll() {
  const c = requireOnline();
  const ctl = await c.resume();
  app.set((s) => ({ cache: { ...s.cache, control: ctl && typeof ctl.paused === 'boolean' ? ctl : { paused: false } } }));
  await syncNow();
}

// ---------- local state ----------

export function markRead(ids: string[]) {
  const next = { ...app.get().readIds };
  let changed = false;
  for (const id of ids) {
    if (!next[id]) {
      next[id] = true;
      changed = true;
    }
  }
  if (!changed) return;
  app.set({ readIds: next });
  void writeJSON(K.read, next);
}

export function updateSettings(patch: Partial<Settings>) {
  const settings = { ...app.get().settings, ...patch };
  app.set({ settings });
  void writeJSON(K.settings, settings);
}

let toastTimer: ReturnType<typeof setTimeout> | undefined;
export function showToast(t: Omit<Toast, 'id'>) {
  if (toastTimer) clearTimeout(toastTimer);
  app.set({ toast: { ...t, id: ulid() } });
  toastTimer = setTimeout(() => app.set({ toast: null }), 5000);
}
export function dismissToast() {
  if (toastTimer) clearTimeout(toastTimer);
  app.set({ toast: null });
}

export function setLocked(locked: boolean) {
  app.set({ locked });
}

export function setOnline(online: boolean) {
  const was = app.get().online;
  app.set({ online });
  if (online && !was) void syncNow();
}

export function messageForError(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.isNetwork) return 'No connection to the server.';
    if (e.status === 429) return 'Too many requests. Wait a moment and try again.';
    return e.message;
  }
  return e instanceof Error ? e.message : 'Something went wrong.';
}
