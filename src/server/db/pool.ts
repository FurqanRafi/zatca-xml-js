import { Pool } from "pg";
import { config } from "../config";
import { assertValidSchemaName } from "./schema";

let poolInstance: Pool | null = null;

export const getPool = (): Pool => {
    if (!poolInstance) {
        if (!config.databaseUrl) {
            throw new Error(
                "DATABASE_URL is not configured. Set DATABASE_URL in .env before using PostgreSQL."
            );
        }
        poolInstance = new Pool({
            connectionString: config.databaseUrl,
            ssl: config.databaseSsl ? { rejectUnauthorized: false } : undefined,
            max: 10,
            idleTimeoutMillis: 30000,
            connectionTimeoutMillis: 10000,
        });
    }
    return poolInstance;
};

export const closePool = async (): Promise<void> => {
    if (poolInstance) {
        const toClose = poolInstance;
        poolInstance = null;
        await toClose.end();
    }
};

export const checkDbHealth = async (): Promise<{
    connected: boolean;
    schema: string;
    error?: string;
}> => {
    const schema = assertValidSchemaName(config.databaseSchema);
    try {
        const pool = getPool();
        await pool.query("SELECT 1");
        return { connected: true, schema };
    } catch (err) {
        return {
            connected: false,
            schema,
            error: err instanceof Error ? err.message : "Database health check failed",
        };
    }
};
