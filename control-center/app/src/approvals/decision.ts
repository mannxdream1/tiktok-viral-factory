import type { Approval, Decision, DecisionRequest } from '../api/types';

export const CONFIRM_WORD = 'CONFIRM';

export class DecisionError extends Error {
  constructor(
    readonly code: 'not_allowed' | 'note_required' | 'confirmation_required' | 'expired',
    message: string,
  ) {
    super(message);
    this.name = 'DecisionError';
  }
}

export function isExpired(a: Approval, now: Date = new Date()): boolean {
  return a.status === 'expired' || (a.status === 'pending' && !!a.expiresAt && new Date(a.expiresAt) <= now);
}

/** Which decisions the owner may make right now (mirrors the server rules in the contract). */
export function allowedDecisions(a: Approval, now: Date = new Date()): Decision[] {
  if (a.status === 'pending' && !isExpired(a, now)) return ['approve', 'reject', 'request_revision'];
  if (a.status === 'approved' && !a.execution) return ['cancel'];
  return [];
}

export function requiresHighRiskConfirmation(a: Approval, d: Decision): boolean {
  return d === 'approve' && a.risk === 'high';
}

export function isConfirmTextValid(typed: string): boolean {
  return typed.trim() === CONFIRM_WORD;
}

export interface HighRiskConfirmation {
  typed: string;
  /** Biometric or device-passcode check passed (or the device has no lock at all; see README). */
  authenticated: boolean;
}

/**
 * Validate a decision and build the request body. A high-risk approve is only built when the
 * typed confirmation and the device authentication both passed; then confirmHighRisk is true.
 */
export function buildDecisionRequest(args: {
  approval: Approval;
  decision: Decision;
  clientId: string;
  note?: string;
  confirmation?: HighRiskConfirmation;
  now?: Date;
}): DecisionRequest {
  const { approval, decision, clientId, note, confirmation, now } = args;
  if (isExpired(approval, now) && decision !== 'cancel') throw new DecisionError('expired', 'This approval has expired.');
  if (!allowedDecisions(approval, now).includes(decision)) {
    throw new DecisionError('not_allowed', `Can't ${decision.replace('_', ' ')} an approval that is ${approval.status}.`);
  }
  const trimmed = note?.trim();
  if (decision === 'request_revision' && !trimmed) throw new DecisionError('note_required', 'Add a note describing the revision.');
  const req: DecisionRequest = { decision, clientId };
  if (trimmed) req.note = trimmed;
  if (requiresHighRiskConfirmation(approval, decision)) {
    if (!confirmation || !isConfirmTextValid(confirmation.typed) || !confirmation.authenticated) {
      throw new DecisionError('confirmation_required', 'High-risk approvals need typed CONFIRM and device authentication.');
    }
    req.confirmHighRisk = true;
  }
  return req;
}

/** Status the UI shows when a decision is still in the outbox. */
export function optimisticStatus(d: Decision): Approval['status'] {
  return d === 'approve' ? 'approved' : d === 'reject' ? 'rejected' : d === 'cancel' ? 'cancelled' : 'revision_requested';
}
