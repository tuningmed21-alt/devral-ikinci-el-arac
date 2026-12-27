import 'server-only';
import { DEFAULT_MONETIZATION, type MonetizationSettings } from '@/domain/monetization';
import { sql } from './db';

export type Settings = {
  newVehicleRuleUntil: string;
  listingDays: number;
  announcement: string;
  maxPhotos: number;
} & MonetizationSettings;

const DEFAULTS: Settings = {
  newVehicleRuleUntil: '2027-01-01',
  listingDays: 60,
  announcement: '',
  maxPhotos: 20,
  ...DEFAULT_MONETIZATION,
};
let cached: { at: number; v: Settings } | null = null;
export async function getSettings(fresh = false): Promise<Settings> {
  if (!fresh && cached && Date.now() - cached.at < 30_000) return cached.v;
  const v = { ...DEFAULTS, ...Object.fromEntries((await sql`SELECT key, value FROM settings`).map((r) => [r.key, r.value])) } as Settings;
  cached = { at: Date.now(), v }; return v;
}
export async function setSetting(key: keyof Settings, value: unknown) { await sql`INSERT INTO settings (key, value) VALUES (${key}, ${sql.json(value as never)}) ON CONFLICT (key) DO UPDATE SET value = excluded.value, updated_at = now()`; cached = null; }
