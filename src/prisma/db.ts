import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';
import type { Contract } from './contract.d.js';
import contractJson from './contract.json' with { type: 'json' };

export const contract = contractFromJson<Contract>(contractJson);

/** A database client. The app makes one (DatabaseModule); scripts make their own and close it. */
export interface PoolSettings {
  max: number;
  connectionTimeoutMillis: number;
  idleTimeoutMillis: number;
}

export function createDb(url: string, pool: PoolSettings = { max: 10, connectionTimeoutMillis: 30_000, idleTimeoutMillis: 300_000 }) {
  return postgres({ contract, url, poolOptions: pool });
}

export type Db = ReturnType<typeof createDb>;
/** The models, from the client or from inside a transaction. */
export type Orm = Db['orm']['public'];
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
/** What runs queries: the client, or a transaction. Bulk writes need its SQL builder. */
export type Executor = Db | Tx;
