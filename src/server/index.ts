import { createApp } from "./app";
import { config } from "./config";

const app = createApp();

const server = app.listen(config.port, () => {
    console.log("=========================================================");
    console.log(`  ZATCA Sandbox REST API running on http://localhost:${config.port}`);
    console.log(`  Health Check : http://localhost:${config.port}/health`);
    console.log(`  Swagger UI   : http://localhost:${config.port}/api-docs`);
    console.log(`  Environment  : ${config.zatcaEnv}`);
    console.log("=========================================================");
});

const shutdown = () => {
    server.close(() => {
        process.exit(0);
    });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
