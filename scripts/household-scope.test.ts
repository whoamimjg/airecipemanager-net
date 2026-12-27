// @vitest-environment node
import { describe, it, expect } from 'vitest';
import { parseHouseholdScope, resolveHouseholdScope } from '../supabase/functions/_shared/household-scope';
const paidMember = { role: 'member', owner_id: 'owner', data_owner_id: 'owner', paid: true, plan: 'pro' };
describe('Edge household scope', () => {
  it.each(['basic','pro','unlimited'])('allows a verified member on %s', plan => {
    expect(parseHouseholdScope('member', { ...paidMember, plan }).dataOwnerId).toBe('owner');
  });
  it('keeps owner identity unchanged', () => {
    expect(parseHouseholdScope('owner', { ...paidMember, role: 'owner' }).actorId).toBe('owner');
  });
  it('returns lapsed households to personal scope', () => {
    expect(parseHouseholdScope('member', { ...paidMember, paid: false, plan: 'free', data_owner_id: 'member' }).dataOwnerId).toBe('member');
  });
  it.each([null, {}, { ...paidMember, data_owner_id: 'stranger' }, { ...paidMember, paid: 'true' },
    { ...paidMember, plan: 'free' }, { ...paidMember, plan: ['pro'] }, { ...paidMember, paid: false }, { ...paidMember, role: 'owner' }])('rejects invalid scope %j', scope => {
      expect(() => parseHouseholdScope('member', scope)).toThrow();
    });
  it('fails closed on RPC errors', async () => {
    await expect(resolveHouseholdScope('member', async () => ({ data: paidMember, error: new Error('down') }))).rejects.toThrow();
  });
});
