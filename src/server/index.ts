import http from "http";
import { createApp } from "./app";
import { config } from "./config";
import { runMigrations } from "./db/migrate";
import { closePool } from "./db/pool";

let server: http.Server | null = null;

const start = async () => {
    await runMigrations();

    const app = createApp();
    server = app.listen(config.port, () => {
        console.log("=========================================================");
        console.log(`  ZATCA Sandbox REST API running on http://localhost:${config.port}`);
        console.log(`  Health Check : http://localhost:${config.port}/health`);
        console.log(`  Swagger UI   : http://localhost:${config.port}/api-docs`);
        console.log(`  Environment  : ${config.zatcaEnv}`);
        console.log(`  Database     : PostgreSQL (schema: ${config.databaseSchema})`);
        console.log("=========================================================");
    });
};

const shutdown = async () => {
    try {
        if (server) {
            await new Promise<void>((resolve) => {
                server!.close(() => resolve());
            });
        }
        await closePool();
        process.exit(0);
    } catch (err) {
        console.error("Error during graceful shutdown:", err);
        process.exit(1);
    }
};

process.on("SIGINT", () => {
    void shutdown();
});
process.on("SIGTERM", () => {
    void shutdown();
});

start().catch(async (err) => {
    console.error("Failed to start server:", err);
    await closePool().catch(() => {});
    process.exit(1);
});
