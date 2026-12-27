import 'server-only';
import postgres from 'postgres';
import { env } from './env';

const g = globalThis as { __sql?: postgres.Sql };
/** prepare:false, Neon ve benzeri havuzlu (PgBouncer) bağlantılar için gerekir. */
export const sql: postgres.Sql = new Proxy(function () {} as unknown as postgres.Sql, {
  apply: (_t, _s, a) => (client() as unknown as (...x: unknown[]) => unknown)(...a),
  get: (_t, k) => { const c = client() as unknown as Record<PropertyKey, unknown>; const v = c[k]; return typeof v === 'function' ? (v as (...x: unknown[]) => unknown).bind(c) : v; },
});
function client() {
  return (g.__sql ??= postgres(env.databaseUrl, { prepare: false, max: Number(process.env.DB_POOL ?? 5), idle_timeout: 20, connect_timeout: 15, onnotice: () => {}, types: { bigint: { to: 20, from: [20], serialize: (x: number) => String(x), parse: (x: string) => Number(x) } } }));
}
export type Tx = postgres.TransactionSql;
export const json = (v: unknown) => sql.json(v as postgres.JSONValue);
