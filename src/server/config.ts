import dotenv from "dotenv";
import path from "path";
import { z } from "zod";

dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const envSchema = z.object({
    PORT: z.coerce.number().int().positive().default(3000),
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    ZATCA_ENV: z.literal("sandbox").default("sandbox"),
    ZATCA_SANDBOX_URL: z
        .string()
        .url()
        .default("https://gw-fatoora.zatca.gov.sa/e-invoicing/developer-portal"),
    STORAGE_FILE: z.string().min(1).default("./data/sandbox-storage.json"),
    API_KEY: z.string().optional().default(""),
    OPENSSL_BIN: z.string().optional().default(""),
    LOG_LEVEL: z.enum(["debug", "info", "warn", "error"]).default("debug"),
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
    storageFile: path.resolve(process.cwd(), parsed.data.STORAGE_FILE),
    apiKey: parsed.data.API_KEY.trim(),
    opensslBin: parsed.data.OPENSSL_BIN.trim(),
    logLevel: parsed.data.LOG_LEVEL,
} as const;

if (config.opensslBin) {
    process.env.OPENSSL_BIN = config.opensslBin;
}
process.env.ZATCA_SANDBOX_URL = config.zatcaSandboxUrl;
