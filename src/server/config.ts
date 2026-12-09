import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const envSchema = z
    .object({
        PORT: z.coerce.number().int().positive().default(3000),
        NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
        ZATCA_ENV: z.literal("sandbox").default("sandbox"),
        ZATCA_SANDBOX_URL: z
            .string()
            .url()
            .default("https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal"),
        DATABASE_URL: z.string().trim().min(1, "DATABASE_URL is required"),
        DATABASE_SCHEMA: z
            .string()
            .trim()
            .regex(/^[a-zA-Z_][a-zA-Z0-9_]*$/, "DATABASE_SCHEMA must be a valid SQL identifier")
            .default("zatca_integration"),
        DATABASE_SSL: z.enum(["true", "false"]).optional().default("false"),
        ENCRYPTION_KEY: z.string().optional().default(""),
        API_KEY: z.string().optional().default(""),
        OPENSSL_BIN: z.string().optional().default(""),
        LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("debug"),
    })
    .superRefine((data, ctx) => {
        const key = data.ENCRYPTION_KEY.trim();
        if (key && !/^[0-9a-fA-F]{64}$/.test(key)) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["ENCRYPTION_KEY"],
                message: "ENCRYPTION_KEY must be a 64-character hex string (32 bytes for AES-256-GCM)",
            });
        }
    });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
    const formatted = parsed.error.issues
        .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
        .join("; ");
    throw new Error(`Invalid environment configuration: ${formatted}`);
}

export const config = {
    port: parsed.data.PORT,
    nodeEnv: parsed.data.NODE_ENV,
    zatcaEnv: parsed.data.ZATCA_ENV,
    zatcaSandboxUrl: parsed.data.ZATCA_SANDBOX_URL.replace(/\/+$/, ""),
    databaseUrl: parsed.data.DATABASE_URL,
    databaseSchema: parsed.data.DATABASE_SCHEMA,
    databaseSsl: parsed.data.DATABASE_SSL === "true",
    encryptionKey: parsed.data.ENCRYPTION_KEY.trim(),
    apiKey: parsed.data.API_KEY.trim(),
    opensslBin: parsed.data.OPENSSL_BIN.trim(),
    logLevel: parsed.data.LOG_LEVEL,
} as const;

if (config.opensslBin) {
    process.env.OPENSSL_BIN = config.opensslBin;
}
process.env.ZATCA_SANDBOX_URL = config.zatcaSandboxUrl;
