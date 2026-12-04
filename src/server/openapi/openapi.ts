import { config } from "../config";

export const openApiSpec = {
    openapi: "3.0.3",
    info: {
        title: "ZATCA Phase 2 Sandbox REST API",
        version: "1.0.0",
        description:
            "Local Node.js + Express REST API wrapper around zatca-xml-js for ZATCA Phase 2 Sandbox onboarding, compliance checks, CSID issuance, and B2C/B2B invoice submission.",
    },
    servers: [
        {
            url: `http://localhost:${config.port}`,
            description: "Local Sandbox API Server",
        },
    ],
    tags: [
        { name: "Health", description: "Server health and environment status" },
        { name: "EGS", description: "EGS onboarding and lifecycle status" },
        { name: "Compliance", description: "Sandbox compliance invoice checks" },
        { name: "Certificates", description: "Sandbox Production CSID issuance and renewal" },
        { name: "Invoices", description: "Simplified (B2C) and Standard (B2B) invoice submission" },
    ],
    components: {
        securitySchemes: {
            ApiKeyAuth: {
                type: "apiKey",
                in: "header",
                name: "x-api-key",
                description: "Optional API key header (enforced only when API_KEY is set in .env)",
            },
        },
        schemas: {
            ApiErrorDetail: {
                type: "object",
                properties: {
                    code: { type: "string", example: "VALIDATION_ERROR" },
                    message: { type: "string", example: "Invalid request field" },
                    field: { type: "string", example: "issueDate" },
                    source: { type: "string", enum: ["API", "ZATCA", "SYSTEM"] },
                },
                required: ["code", "message", "source"],
            },
            ApiWarningDetail: {
                type: "object",
                properties: {
                    code: { type: "string" },
                    category: { type: "string" },
                    message: { type: "string" },
                    source: { type: "string", enum: ["API", "ZATCA"] },
                },
                required: ["message"],
            },
            ErrorResponse: {
                type: "object",
                properties: {
                    success: { type: "boolean", example: false },
                    data: { type: "object", nullable: true, example: null },
                    warnings: {
                        type: "array",
                        items: { $ref: "#/components/schemas/ApiWarningDetail" },
                    },
                    errors: {
                        type: "array",
                        items: { $ref: "#/components/schemas/ApiErrorDetail" },
                    },
                },
                required: ["success", "data", "warnings", "errors"],
            },
        },
    },
    paths: {
        "/health": {
            get: {
                tags: ["Health"],
                summary: "Server health & Sandbox configuration status",
                responses: {
                    "200": {
                        description: "Server is healthy",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: {
                                            type: "object",
                                            properties: {
                                                status: { type: "string", example: "ok" },
                                                service: { type: "string", example: "zatca-sandbox-api" },
                                                environment: { type: "string", example: "sandbox" },
                                                apiKeyRequired: { type: "boolean", example: false },
                                                timestamp: { type: "string", format: "date-time" },
                                            },
                                        },
                                        warnings: { type: "array", items: {} },
                                        errors: { type: "array", items: {} },
                                    },
                                },
                            },
                        },
                    },
                },
            },
        },
    },
};
