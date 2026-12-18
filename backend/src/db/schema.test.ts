import { describe, it, expect } from 'vitest';
import {
  CREATE_STAR_SYSTEMS_TABLE,
  CREATE_PLAYERS_TABLE,
  CREATE_BATTLES_TABLE,
  CREATE_RESOURCE_EVENTS_TABLE,
  CREATE_INDEXER_STATE_TABLE,
  CREATE_FLEET_SNAPSHOTS_TABLE,
  CREATE_TRADE_OFFERS_TABLE,
  CREATE_NOTIFICATIONS_TABLE,
  CREATE_BATTLE_ROUNDS_TABLE,
  ALL_TABLES,
} from './schema';

// schema.ts holds no logic, only SQL string constants kept as a human-readable
// reference (the live schema is managed by migrations/, see #139). These
// tests assert the constants are well-formed `CREATE TABLE IF NOT EXISTS`
// statements for the expected table name, and that ALL_TABLES stays in sync
// with the individual exports.

const TABLES: Array<[string, string]> = [
  ['star_systems', CREATE_STAR_SYSTEMS_TABLE],
  ['players', CREATE_PLAYERS_TABLE],
  ['battles', CREATE_BATTLES_TABLE],
  ['resource_events', CREATE_RESOURCE_EVENTS_TABLE],
  ['indexer_state', CREATE_INDEXER_STATE_TABLE],
  ['fleet_snapshots', CREATE_FLEET_SNAPSHOTS_TABLE],
  ['trade_offers', CREATE_TRADE_OFFERS_TABLE],
  ['notifications', CREATE_NOTIFICATIONS_TABLE],
  ['battle_rounds', CREATE_BATTLE_ROUNDS_TABLE],
];

describe('schema table definitions', () => {
  it.each(TABLES)('%s statement creates the expected table', (tableName, sql) => {
    expect(typeof sql).toBe('string');
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS/);
    expect(sql).toContain(tableName);
  });

  it('ALL_TABLES contains exactly the exported table statements, in order', () => {
    expect(ALL_TABLES).toEqual(TABLES.map(([, sql]) => sql));
  });
});
