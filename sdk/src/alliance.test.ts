import { describe, it, expect, vi } from 'vitest';
import { Keypair, StrKey } from '@stellar/stellar-sdk';
import { AllianceClient, Alliance } from './alliance.js';
import { StarboundClient } from './client.js';

const PLAYER = Keypair.random().publicKey();
const ALLIANCE_CONTRACT = StrKey.encodeContract(Buffer.alloc(32, 9));
const ALLIANCE_ID = 'alliance-001';

function makeClient(overrides: Record<string, ReturnType<typeof vi.fn>>): StarboundClient {
  return { contractIds: { alliance: ALLIANCE_CONTRACT }, ...overrides } as unknown as StarboundClient;
}

// ── createAlliance ───────────────────────────────────────────────────────────

describe('AllianceClient.createAlliance', () => {
  it('submits a create_alliance transaction with the player address and alliance name', async () => {
    const submitTransaction = vi.fn().mockResolvedValue({ status: 'SUCCESS' });
    const alliance = new AllianceClient(makeClient({ submitTransaction }));
    const sign = vi.fn();

    await alliance.createAlliance(PLAYER, 'Iron Pact', sign);

    expect(submitTransaction).toHaveBeenCalledTimes(1);
    const options = submitTransaction.mock.calls[0][0];
    expect(options.sourceAddress).toBe(PLAYER);
    expect(options.sign).toBe(sign);
  });

  it('propagates errors thrown by submitTransaction', async () => {
    const submitTransaction = vi.fn().mockRejectedValue(new Error('tx failed'));
    const alliance = new AllianceClient(makeClient({ submitTransaction }));

    await expect(alliance.createAlliance(PLAYER, 'Iron Pact', vi.fn())).rejects.toThrow('tx failed');
  });
});

// ── joinAlliance ─────────────────────────────────────────────────────────────

describe('AllianceClient.joinAlliance', () => {
  it('submits a join_alliance transaction with the player address and alliance id', async () => {
    const submitTransaction = vi.fn().mockResolvedValue({ status: 'SUCCESS' });
    const alliance = new AllianceClient(makeClient({ submitTransaction }));
    const sign = vi.fn();

    await alliance.joinAlliance(PLAYER, ALLIANCE_ID, sign);

    expect(submitTransaction).toHaveBeenCalledTimes(1);
    const options = submitTransaction.mock.calls[0][0];
    expect(options.sourceAddress).toBe(PLAYER);
    expect(options.sign).toBe(sign);
  });

  it('propagates errors thrown by submitTransaction', async () => {
    const submitTransaction = vi.fn().mockRejectedValue(new Error('network error'));
    const alliance = new AllianceClient(makeClient({ submitTransaction }));

    await expect(alliance.joinAlliance(PLAYER, ALLIANCE_ID, vi.fn())).rejects.toThrow('network error');
  });
});

// ── leaveAlliance ────────────────────────────────────────────────────────────

describe('AllianceClient.leaveAlliance', () => {
  it('submits a leave_alliance transaction with the player address and alliance id', async () => {
    const submitTransaction = vi.fn().mockResolvedValue({ status: 'SUCCESS' });
    const alliance = new AllianceClient(makeClient({ submitTransaction }));
    const sign = vi.fn();

    await alliance.leaveAlliance(PLAYER, ALLIANCE_ID, sign);

    expect(submitTransaction).toHaveBeenCalledTimes(1);
    const options = submitTransaction.mock.calls[0][0];
    expect(options.sourceAddress).toBe(PLAYER);
    expect(options.sign).toBe(sign);
  });

  it('propagates errors thrown by submitTransaction', async () => {
    const submitTransaction = vi.fn().mockRejectedValue(new Error('leave failed'));
    const alliance = new AllianceClient(makeClient({ submitTransaction }));

    await expect(alliance.leaveAlliance(PLAYER, ALLIANCE_ID, vi.fn())).rejects.toThrow('leave failed');
  });
});

// ── getAlliance ──────────────────────────────────────────────────────────────

describe('AllianceClient.getAlliance', () => {
  const rawAlliance: Alliance = {
    id: 1,
    leader: PLAYER,
    name: 'Iron Pact',
    members: [PLAYER],
  };

  it('calls get_alliance with the alliance id and returns the alliance data', async () => {
    const simulateReadCall = vi.fn().mockResolvedValue(rawAlliance);
    const alliance = new AllianceClient(makeClient({ simulateReadCall }));

    const result = await alliance.getAlliance(ALLIANCE_ID);

    expect(result).toEqual(rawAlliance);
    expect(simulateReadCall).toHaveBeenCalledWith(
      ALLIANCE_CONTRACT,
      'get_alliance',
      [expect.anything()]
    );
  });

  it('propagates errors thrown by simulateReadCall', async () => {
    const simulateReadCall = vi.fn().mockRejectedValue(new Error('not found'));
    const alliance = new AllianceClient(makeClient({ simulateReadCall }));

    await expect(alliance.getAlliance(ALLIANCE_ID)).rejects.toThrow('not found');
  });
});
