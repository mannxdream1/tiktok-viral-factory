/**
 * Types mirroring CONTRACT.md (v1). The contract is the source of truth;
 * keep these in sync with ../../CONTRACT.md.
 */
export type Severity = 'urgent' | 'update' | 'report';
export type Risk = 'low' | 'medium' | 'high';
export type ApprovalStatus =
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'revision_requested'
  | 'cancelled'
  | 'executed'
  | 'failed'
  | 'expired';
export type Decision = 'approve' | 'reject' | 'request_revision' | 'cancel';
export type Team = 'studio' | 'tech' | 'core';
export type Role = 'owner' | 'viewer' | 'agent';

export interface Event {
  id: string;
  seq: number;
  ts: string;
  actor: string;
  kind: string;
  severity: Severity;
  title: string;
  body?: string;
  team?: string;
  refType?: 'approval' | 'message' | 'agent' | 'session';
  refId?: string;
  data?: Record<string, unknown>;
}

export interface Artifact {
  name: string;
  url: string;
}

export interface Approval {
  id: string;
  createdAt: string;
  requestedBy: string;
  title: string;
  action: string;
  why: string;
  expectedResult: string;
  risks: string;
  risk: Risk;
  reversible: boolean;
  rollback?: string;
  payload?: Record<string, unknown>;
  status: ApprovalStatus;
  decision?: { decision: Decision; by: string; at: string; note?: string; confirmedHighRisk?: boolean };
  execution?: { at: string; ok: boolean; summary: string; artifacts?: Artifact[] };
  expiresAt?: string;
}

export interface Message {
  id: string;
  ts: string;
  from: 'owner' | string;
  text: string;
  clientId?: string;
  team?: string;
  readByAgentsAt?: string;
}

export interface Agent {
  id: string;
  name: string;
  team: Team;
  role: string;
  enabled: boolean;
  lastSeenAt?: string;
}

export interface Control {
  paused: boolean;
  pausedAt?: string;
  pausedBy?: string;
  reason?: string;
}

/** The contract names the user object but not its fields; we read these defensively. */
export interface User {
  id?: string;
  role: Role;
  name?: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface PairResponse extends AuthTokens {
  user: User;
}

/** Session shape is not spelled out in the contract; all fields but id are optional. */
export interface Session {
  id: string;
  deviceName?: string;
  platform?: string;
  createdAt?: string;
  lastUsedAt?: string;
  current?: boolean;
  role?: Role;
}

export interface SyncResponse {
  events: Event[];
  approvals: Approval[];
  messages: Message[];
  agents: Agent[];
  control: Control;
  cursor: number;
}

export interface EventQuery {
  q?: string;
  kind?: string;
  severity?: Severity;
  team?: string;
  before?: number;
  limit?: number;
}

export interface DecisionRequest {
  decision: Decision;
  note?: string;
  confirmHighRisk?: boolean;
  clientId: string;
}

export interface ApiErrorBody {
  error: { code: string; message: string };
}

export type Platform = 'ios' | 'android' | 'web';
