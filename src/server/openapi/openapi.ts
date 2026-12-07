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
            EgsLocation: {
                type: "object",
                properties: {
                    city: { type: "string", example: "Riyadh" },
                    citySubdivision: { type: "string", example: "Olaya" },
                    street: { type: "string", example: "King Fahd Road" },
                    plotIdentification: { type: "string", example: "1234", pattern: "^\\d{4}$" },
                    building: { type: "string", example: "1234", pattern: "^\\d{4}$" },
                    postalZone: { type: "string", example: "12211", pattern: "^\\d{5}$" },
                },
                required: [
                    "city",
                    "citySubdivision",
                    "street",
                    "plotIdentification",
                    "building",
                    "postalZone",
                ],
            },
            EgsBusinessInfo: {
                type: "object",
                properties: {
                    customId: { type: "string", example: "EGS1-886431145" },
                    model: { type: "string", example: "POS-1" },
                    crnNumber: { type: "string", example: "1010010000" },
                    vatName: { type: "string", example: "Maximum Speed Tech Supply LTD" },
                    vatNumber: { type: "string", example: "399999999900003", pattern: "^3\\d{13}3$" },
                    branchName: { type: "string", example: "Main Branch" },
                    branchIndustry: { type: "string", example: "Retail" },
                    location: { $ref: "#/components/schemas/EgsLocation" },
                },
                required: [
                    "customId",
                    "model",
                    "crnNumber",
                    "vatName",
                    "vatNumber",
                    "branchName",
                    "branchIndustry",
                    "location",
                ],
            },
            CreateEgsRequest: {
                type: "object",
                properties: {
                    otp: { type: "string", example: "123345", pattern: "^\\d{6}$" },
                    solutionName: { type: "string", example: "MyPOS" },
                    egs: { $ref: "#/components/schemas/EgsBusinessInfo" },
                },
                required: ["otp", "solutionName", "egs"],
            },
            SafeCertificateMetadata: {
                type: "object",
                properties: {
                    issued: { type: "boolean", example: true },
                    requestId: { type: "string", example: "1234567890" },
                    issuedAt: { type: "string", format: "date-time" },
                    renewedAt: { type: "string", format: "date-time" },
                    validFrom: { type: "string" },
                    validTo: { type: "string" },
                    serialNumber: { type: "string" },
                },
                required: ["issued"],
            },
            ComplianceSummary: {
                type: "object",
                properties: {
                    checkedAt: { type: "string", format: "date-time", nullable: true },
                    totalChecked: { type: "integer", example: 0 },
                    passedCount: { type: "integer", example: 0 },
                    failedCount: { type: "integer", example: 0 },
                    allPassed: { type: "boolean", example: false },
                },
                required: ["checkedAt", "totalChecked", "passedCount", "failedCount", "allPassed"],
            },
            PublicEgsView: {
                type: "object",
                properties: {
                    egsId: { type: "string", example: "egs_6f4d20e0-6bfe-4a80-9389-7dabe6620f12" },
                    uuid: { type: "string", format: "uuid" },
                    environment: { type: "string", enum: ["sandbox"], example: "sandbox" },
                    solutionName: { type: "string", example: "MyPOS" },
                    status: {
                        type: "string",
                        enum: [
                            "CREATED",
                            "COMPLIANCE_CSID_ISSUED",
                            "COMPLIANCE_FAILED",
                            "COMPLIANCE_PASSED",
                            "PRODUCTION_CSID_ACTIVE",
                        ],
                        example: "COMPLIANCE_CSID_ISSUED",
                    },
                    businessInfo: { $ref: "#/components/schemas/EgsBusinessInfo" },
                    currentIcv: { type: "integer", example: 0 },
                    lastInvoiceHash: { type: "string" },
                    blockedInvoiceId: { type: "string", nullable: true, example: null },
                    complianceSummary: { $ref: "#/components/schemas/ComplianceSummary" },
                    complianceCertificate: { $ref: "#/components/schemas/SafeCertificateMetadata" },
                    productionCertificate: { $ref: "#/components/schemas/SafeCertificateMetadata" },
                    createdAt: { type: "string", format: "date-time" },
                    updatedAt: { type: "string", format: "date-time" },
                },
                required: [
                    "egsId",
                    "uuid",
                    "environment",
                    "solutionName",
                    "status",
                    "businessInfo",
                    "currentIcv",
                    "lastInvoiceHash",
                    "blockedInvoiceId",
                    "complianceSummary",
                    "complianceCertificate",
                    "productionCertificate",
                    "createdAt",
                    "updatedAt",
                ],
            },
            ComplianceSampleResult: {
                type: "object",
                properties: {
                    sampleId: { type: "string", example: "simplified_invoice" },
                    label: { type: "string", example: "Simplified Tax Invoice" },
                    invoiceType: { type: "string", enum: ["simplified", "standard"] },
                    documentType: { type: "string", enum: ["invoice", "credit_note", "debit_note"] },
                    uuid: { type: "string", format: "uuid" },
                    icv: { type: "integer", example: 1 },
                    invoiceHash: { type: "string" },
                    passed: { type: "boolean", example: true },
                    zatcaStatus: { type: "string", example: "REPORTED" },
                    warnings: {
                        type: "array",
                        items: { $ref: "#/components/schemas/ApiWarningDetail" },
                    },
                    errors: {
                        type: "array",
                        items: { $ref: "#/components/schemas/ApiErrorDetail" },
                    },
                    zatcaResponse: { type: "object", nullable: true },
                    checkedAt: { type: "string", format: "date-time" },
                },
                required: [
                    "sampleId",
                    "label",
                    "invoiceType",
                    "documentType",
                    "uuid",
                    "icv",
                    "invoiceHash",
                    "passed",
                    "zatcaStatus",
                    "warnings",
                    "errors",
                    "zatcaResponse",
                    "checkedAt",
                ],
            },
            ComplianceReportData: {
                type: "object",
                properties: {
                    egsId: { type: "string", example: "egs_6f4d20e0-6bfe-4a80-9389-7dabe6620f12" },
                    status: {
                        type: "string",
                        enum: [
                            "CREATED",
                            "COMPLIANCE_CSID_ISSUED",
                            "COMPLIANCE_FAILED",
                            "COMPLIANCE_PASSED",
                            "PRODUCTION_CSID_ACTIVE",
                        ],
                        example: "COMPLIANCE_PASSED",
                    },
                    checkedAt: { type: "string", format: "date-time", nullable: true },
                    summary: {
                        type: "object",
                        properties: {
                            totalChecked: { type: "integer", example: 6 },
                            passedCount: { type: "integer", example: 6 },
                            failedCount: { type: "integer", example: 0 },
                            allPassed: { type: "boolean", example: true },
                        },
                        required: ["totalChecked", "passedCount", "failedCount", "allPassed"],
                    },
                    results: {
                        type: "array",
                        items: { $ref: "#/components/schemas/ComplianceSampleResult" },
                    },
                },
                required: ["egsId", "status", "checkedAt", "summary", "results"],
            },
            RenewProductionCsidRequest: {
                type: "object",
                properties: {
                    otp: { type: "string", example: "123345", pattern: "^\\d{6}$" },
                    regenerateKeys: { type: "boolean", default: true, example: true },
                },
                required: ["otp"],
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
        "/api/v1/egs": {
            post: {
                tags: ["EGS"],
                summary: "Create/onboard an EGS unit and request a Sandbox Compliance CSID",
                security: [{}, { ApiKeyAuth: [] }],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: { $ref: "#/components/schemas/CreateEgsRequest" },
                        },
                    },
                },
                responses: {
                    "201": {
                        description: "EGS created and Sandbox Compliance CSID issued",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: {
                                            allOf: [
                                                { $ref: "#/components/schemas/PublicEgsView" },
                                                {
                                                    type: "object",
                                                    properties: {
                                                        complianceRequestId: { type: "string" },
                                                    },
                                                    required: ["complianceRequestId"],
                                                },
                                            ],
                                        },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid request payload",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "An EGS unit with the same vatNumber and customId already exists",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "422": {
                        description: "ZATCA rejected the CSR or OTP",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "502": {
                        description: "Upstream ZATCA service error",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "504": {
                        description: "Upstream ZATCA request timed out",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
            get: {
                tags: ["EGS"],
                summary: "List all locally stored EGS units",
                security: [{}, { ApiKeyAuth: [] }],
                responses: {
                    "200": {
                        description: "List of EGS units (secrets redacted)",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: {
                                            type: "object",
                                            properties: {
                                                items: {
                                                    type: "array",
                                                    items: { $ref: "#/components/schemas/PublicEgsView" },
                                                },
                                                total: { type: "integer", example: 1 },
                                            },
                                            required: ["items", "total"],
                                        },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/v1/egs/{egsId}": {
            get: {
                tags: ["EGS"],
                summary: "Get EGS details, lifecycle status, and safe certificate metadata",
                security: [{}, { ApiKeyAuth: [] }],
                parameters: [
                    {
                        name: "egsId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Internal EGS identifier",
                    },
                ],
                responses: {
                    "200": {
                        description: "EGS details (secrets redacted)",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: { $ref: "#/components/schemas/PublicEgsView" },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid path parameters",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "404": {
                        description: "EGS not found",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/v1/egs/{egsId}/compliance": {
            post: {
                tags: ["Compliance"],
                summary: "Generate and submit the 6 required Sandbox compliance sample documents",
                security: [{}, { ApiKeyAuth: [] }],
                parameters: [
                    {
                        name: "egsId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Internal EGS identifier",
                    },
                ],
                responses: {
                    "200": {
                        description: "All compliance sample checks passed",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: { $ref: "#/components/schemas/ComplianceReportData" },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid path parameters",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "404": {
                        description: "EGS not found",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "EGS is not in a state eligible for compliance checks",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "422": {
                        description: "One or more compliance samples failed ZATCA validation",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: false },
                                        data: { $ref: "#/components/schemas/ComplianceReportData" },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "502": {
                        description: "Upstream ZATCA service error",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "504": {
                        description: "Upstream ZATCA request timed out",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
            get: {
                tags: ["Compliance"],
                summary: "Get saved Sandbox compliance check results for an EGS unit",
                security: [{}, { ApiKeyAuth: [] }],
                parameters: [
                    {
                        name: "egsId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Internal EGS identifier",
                    },
                ],
                responses: {
                    "200": {
                        description: "Saved compliance check report",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: { $ref: "#/components/schemas/ComplianceReportData" },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid path parameters",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "404": {
                        description: "EGS not found",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
        "/api/v1/egs/{egsId}/production-csid": {
            post: {
                tags: ["Certificates"],
                summary: "Request Sandbox Production CSID after compliance checks pass",
                security: [{}, { ApiKeyAuth: [] }],
                parameters: [
                    {
                        name: "egsId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Internal EGS identifier",
                    },
                ],
                responses: {
                    "200": {
                        description: "Sandbox Production CSID issued",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: {
                                            allOf: [
                                                { $ref: "#/components/schemas/PublicEgsView" },
                                                {
                                                    type: "object",
                                                    properties: {
                                                        productionRequestId: { type: "string" },
                                                    },
                                                    required: ["productionRequestId"],
                                                },
                                            ],
                                        },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid path parameters",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "404": {
                        description: "EGS not found",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "EGS has not passed compliance checks or already has an active Production CSID",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "422": {
                        description: "ZATCA rejected the Production CSID request",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "502": {
                        description: "Upstream ZATCA service error",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "504": {
                        description: "Upstream ZATCA request timed out",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
            patch: {
                tags: ["Certificates"],
                summary: "Renew Sandbox Production CSID using an OTP",
                security: [{}, { ApiKeyAuth: [] }],
                parameters: [
                    {
                        name: "egsId",
                        in: "path",
                        required: true,
                        schema: { type: "string" },
                        description: "Internal EGS identifier",
                    },
                ],
                requestBody: {
                    required: true,
                    content: {
                        "application/json": {
                            schema: { $ref: "#/components/schemas/RenewProductionCsidRequest" },
                        },
                    },
                },
                responses: {
                    "200": {
                        description: "Sandbox Production CSID renewed",
                        content: {
                            "application/json": {
                                schema: {
                                    type: "object",
                                    properties: {
                                        success: { type: "boolean", example: true },
                                        data: {
                                            allOf: [
                                                { $ref: "#/components/schemas/PublicEgsView" },
                                                {
                                                    type: "object",
                                                    properties: {
                                                        productionRequestId: { type: "string" },
                                                    },
                                                    required: ["productionRequestId"],
                                                },
                                            ],
                                        },
                                        warnings: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiWarningDetail" },
                                        },
                                        errors: {
                                            type: "array",
                                            items: { $ref: "#/components/schemas/ApiErrorDetail" },
                                        },
                                    },
                                },
                            },
                        },
                    },
                    "400": {
                        description: "Invalid request payload or path parameters",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "401": {
                        description: "Missing or invalid x-api-key header",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "404": {
                        description: "EGS not found",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "409": {
                        description: "EGS does not have an active Production CSID",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "422": {
                        description: "ZATCA rejected the Production CSID renewal request",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "502": {
                        description: "Upstream ZATCA service error",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                    "504": {
                        description: "Upstream ZATCA request timed out",
                        content: {
                            "application/json": {
                                schema: { $ref: "#/components/schemas/ErrorResponse" },
                            },
                        },
                    },
                },
            },
        },
    },
};
