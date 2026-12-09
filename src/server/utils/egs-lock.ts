import { Pool } from "pg";
import { getPool } from "../db/pool";

/**
 * Acquires a distributed PostgreSQL session-level advisory lock for the given key.
 * Ensures concurrent operations on the same EGS execute strictly one at a time
 * across single or multiple server instances so two invoices can never receive
 * duplicate ICV numbers or read a stale Previous Invoice Hash (PIH).
 */
export const runWithPostgresAdvisoryLock = async <T>(
    pool: Pool,
    key: string,
    task: () => Promise<T>
): Promise<T> => {
    const client = await pool.connect();
    try {
        await client.query("SELECT pg_advisory_lock(hashtext($1))", [key]);
        try {
            return await task();
        } finally {
            await client
                .query("SELECT pg_advisory_unlock(hashtext($1))", [key])
                .catch(() => {});
        }
    } finally {
        client.release();
    }
};

/**
 * Acquires an exclusive PostgreSQL advisory lock for a specific EGS unit.
 */
export const withEgsLock = <T>(egsId: string, task: () => Promise<T>): Promise<T> => {
    return runWithPostgresAdvisoryLock(getPool(), `zatca:egs:${egsId}`, task);
};
