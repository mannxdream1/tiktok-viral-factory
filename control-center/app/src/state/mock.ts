import { Platform } from 'react-native';
import { MockServer, type MockState } from '../api/mockServer';

export const IS_MOCK = process.env.EXPO_PUBLIC_MOCK === '1';
export const MOCK_SERVER_URL = 'https://mock.control-center.local';
export const MOCK_PAIRING_CODE = 'MXDEMO42';

const SNAP_KEY = 'mx.mock.state.v1';
let instance: MockServer | null = null;

/** The in-memory fake server for EXPO_PUBLIC_MOCK=1. On web it survives page reloads via sessionStorage. */
export function getMockServer(): MockServer {
  if (!instance) {
    let state: MockState | undefined;
    if (Platform.OS === 'web') {
      try {
        const raw = globalThis.sessionStorage?.getItem(SNAP_KEY);
        if (raw) state = JSON.parse(raw) as MockState;
      } catch {
        state = undefined;
      }
    }
    instance = new MockServer({ state, autoExecuteMs: 4000, autoReply: true });
    if (state) instance.resumeExecutions();
    if (Platform.OS === 'web') {
      instance.onChange = () => {
        try {
          globalThis.sessionStorage?.setItem(SNAP_KEY, JSON.stringify(instance!.state));
        } catch {
          /* ignore */
        }
      };
    }
  }
  return instance;
}
