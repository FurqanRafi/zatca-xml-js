import express, { Express } from "express";
import swaggerUi from "swagger-ui-express";
import { config } from "./config";
import { openApiSpec } from "./openapi/openapi";
import { apiKeyMiddleware } from "./middleware/api-key";
import { errorHandler, notFoundHandler } from "./middleware/error-handler";
import { sendSuccess } from "./utils/response";
import v1Router from "./routes/v1";

export const createApp = (): Express => {
    const app = express();

    app.disable("x-powered-by");

    // Basic CORS for Swagger UI / local tools
    app.use((req, res, next) => {
        res.setHeader("Access-Control-Allow-Origin", "*");
        res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
        res.setHeader("Access-Control-Allow-Headers", "Content-Type, x-api-key");
        if (req.method === "OPTIONS") {
            res.status(204).end();
            return;
        }
        next();
    });

    app.use(express.json({ limit: "2mb" }));

    // Health check endpoint
    app.get("/health", (_req, res) => {
        sendSuccess(res, {
            status: "ok",
            service: "zatca-sandbox-api",
            environment: config.zatcaEnv,
            apiKeyRequired: Boolean(config.apiKey),
            timestamp: new Date().toISOString(),
        });
    });

    // OpenAPI raw JSON & Swagger UI
    app.get("/api-docs.json", (_req, res) => {
        res.json(openApiSpec);
    });
    app.use("/api-docs", swaggerUi.serve, swaggerUi.setup(openApiSpec));

    // Versioned API routes (/api/v1)
    app.use("/api/v1", apiKeyMiddleware, v1Router);

    // 404 & Global Error Handler
    app.use(notFoundHandler);
    app.use(errorHandler);

    return app;
};
