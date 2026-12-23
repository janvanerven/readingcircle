import Database from 'better-sqlite3';
import { getTableConfig, SQLiteTable } from 'drizzle-orm/sqlite-core';
import { describe, expect, it } from 'vitest';
import { initializeDatabase } from '../src/db/init';
import * as schema from '../src/db/schema';

// The tables are described twice: as SQL in db/init.ts, which creates them, and as a Drizzle
// schema in db/schema.ts, which the queries are typed against. This keeps the two from drifting.
describe('database schema', () => {
  const sqlite = new Database(':memory:');
  initializeDatabase(sqlite);

  const created = new Map<string, Map<string, { notNull: boolean; primaryKey: boolean }>>();
  const tables = sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'").all() as { name: string }[];
  for (const { name } of tables) {
    const columns = sqlite.prepare(`PRAGMA table_info(${name})`).all() as { name: string; notnull: number; pk: number }[];
    created.set(name, new Map(columns.map(c => [c.name, { notNull: c.notnull === 1 || c.pk > 0, primaryKey: c.pk > 0 }])));
  }

  const described = (Object.values(schema) as unknown[])
    .filter((value): value is SQLiteTable => value instanceof SQLiteTable)
    .map(table => getTableConfig(table));

  it('describes every table that is created, and no other', () => {
    expect(described.map(t => t.name).sort()).toEqual([...created.keys()].sort());
  });

  it.each(described.map(t => [t.name, t] as const))('%s has the same columns in both', (name, table) => {
    const keyColumns = new Set(table.primaryKeys.flatMap(key => key.columns.map(c => c.name)));
    const columns = Object.fromEntries(table.columns.map(c => {
      const primaryKey = c.primary || keyColumns.has(c.name);
      return [c.name, { notNull: c.notNull || primaryKey, primaryKey }];
    }));
    expect(columns).toEqual(Object.fromEntries(created.get(name) ?? []));
  });

  it('can be initialized twice', () => {
    expect(() => initializeDatabase(sqlite)).not.toThrow();
  });
});
