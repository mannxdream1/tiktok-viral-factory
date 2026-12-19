import { MockServer } from '../api/mockServer';
import type { Approval } from '../api/types';
import { allowedDecisions, buildDecisionRequest, DecisionError, isConfirmTextValid, requiresHighRiskConfirmation } from '../approvals/decision';
import { pairedClient } from './helpers';

const seed = () => new MockServer().state.approvals;
const high = () => seed().find((a) => a.risk === 'high' && a.status === 'pending')!;
const medium = () => seed().find((a) => a.id === 'apr_02DEPBUMP')!;

describe('approval decision flow', () => {
  it('high-risk approve requires confirmation; other decisions do not', () => {
    expect(requiresHighRiskConfirmation(high(), 'approve')).toBe(true);
    expect(requiresHighRiskConfirmation(high(), 'reject')).toBe(false);
    expect(requiresHighRiskConfirmation(medium(), 'approve')).toBe(false);
  });

  it('refuses to build a high-risk approve without CONFIRM and authentication', () => {
    const a = high();
    const attempt = (typed?: string, authenticated?: boolean) =>
      buildDecisionRequest({ approval: a, decision: 'approve', clientId: 'k', confirmation: typed === undefined ? undefined : { typed, authenticated: !!authenticated } });
    expect(attempt).toThrow(DecisionError);
    expect(() => attempt('confirm', true)).toThrow(/CONFIRM/);
    expect(() => attempt('CONFIRM', false)).toThrow(DecisionError);
    expect(attempt('CONFIRM', true)).toEqual({ decision: 'approve', clientId: 'k', confirmHighRisk: true });
    expect(isConfirmTextValid('  CONFIRM ')).toBe(true);
  });

  it('a low/medium approve never sends confirmHighRisk', () => {
    expect(buildDecisionRequest({ approval: medium(), decision: 'approve', clientId: 'k' })).toEqual({ decision: 'approve', clientId: 'k' });
  });

  it('request revision needs a note', () => {
    expect(() => buildDecisionRequest({ approval: medium(), decision: 'request_revision', clientId: 'k', note: '  ' })).toThrow(/note/);
    expect(buildDecisionRequest({ approval: medium(), decision: 'request_revision', clientId: 'k', note: ' smaller batch ' }).note).toBe('smaller batch');
  });

  it('only allows cancel on approved-not-executed, and nothing on final states', () => {
    const a: Approval = { ...medium(), status: 'approved' };
    expect(allowedDecisions(a)).toEqual(['cancel']);
    expect(allowedDecisions({ ...a, execution: { at: '', ok: true, summary: '' } })).toEqual([]);
    expect(allowedDecisions({ ...a, status: 'rejected' })).toEqual([]);
    expect(() => buildDecisionRequest({ approval: { ...a, status: 'executed' }, decision: 'cancel', clientId: 'k' })).toThrow(DecisionError);
  });

  it('treats a pending approval past expiresAt as expired', () => {
    const a = { ...medium(), expiresAt: '2000-01-01T00:00:00Z' };
    expect(allowedDecisions(a)).toEqual([]);
    expect(() => buildDecisionRequest({ approval: a, decision: 'approve', clientId: 'k' })).toThrow(/expired/);
  });

  it('server enforces confirmHighRisk too (defence in depth)', async () => {
    const { client } = await pairedClient();
    await expect(client.decide('apr_01HIGHRISKPUBLISH', { decision: 'approve', clientId: 'x1' })).rejects.toMatchObject({ status: 400 });
    const req = buildDecisionRequest({ approval: high(), decision: 'approve', clientId: 'x2', confirmation: { typed: 'CONFIRM', authenticated: true } });
    const res = await client.decide('apr_01HIGHRISKPUBLISH', req);
    expect(res.status).toBe('approved');
    expect(res.decision?.confirmedHighRisk).toBe(true);
  });
});
