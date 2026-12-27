import { createHash } from 'node:crypto';

/** v0 mühürleri port içermez; v1 portu da hash girdiğine alır. Eski zincir bozulmaz. */
export const ACCESS_SEAL_FORMAT = 'sha256:port:v1';

export type AccessSealRow = {
  id: string | number;
  at: string | Date;
  ip: string;
  port?: string | null;
  method: string;
  path: string;
  status: number;
  user_id?: string | null;
};

export function accessSealPayload(rows: AccessSealRow[], previous = ''): string {
  const at = (value: string | Date) => value instanceof Date ? value.toISOString() : new Date(value).toISOString();
  return `${previous}\n${rows.map((r) => [r.id, at(r.at), r.ip, r.port ?? '', r.method, r.path, r.status, r.user_id ?? ''].join(';')).join('\n')}`;
}

export function accessSealHash(rows: AccessSealRow[], previous = ''): string {
  return createHash('sha256').update(accessSealPayload(rows, previous)).digest('hex');
}
