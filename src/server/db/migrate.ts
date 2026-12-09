import { Pool } from "pg";
import { config } from "../config";
import { closePool, getPool } from "./pool";
import { assertValidSchemaName, buildSchemaMigrationStatements } from "./schema";

export const runMigrations = async (
    pool?: Pool,
    schemaName: string = config.databaseSchema
): Promise<void> => {
    const schema = assertValidSchemaName(schemaName);
    const statements = buildSchemaMigrationStatements(schema);
    const targetPool = pool ?? getPool();
    const client = await targetPool.connect();

    try {
        await client.query("BEGIN");
        for (const sql of statements) {
            await client.query(sql);
        }
        await client.query("COMMIT");
    } catch (err) {
        await client.query("ROLLBACK").catch(() => {});
        throw err;
    } finally {
        client.release();
    }
};

if (require.main === module) {
    runMigrations()
        .then(async () => {
            console.log(
                `PostgreSQL schema '${config.databaseSchema}' migrated successfully (egs_units, invoices).`
            );
            await closePool();
        })
        .catch(async (err) => {
            console.error("PostgreSQL migration failed:", err);
            await closePool().catch(() => {});
            process.exit(1);
        });
}
