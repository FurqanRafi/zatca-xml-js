import crypto from "crypto";
import { config } from "../config";
import { AppError } from "./response";

const ENCRYPTED_PREFIX = "enc:v1:";
const IV_LENGTH_BYTES = 12;

const parseKeyBuffer = (keyHex: string): Buffer => {
    const trimmed = keyHex.trim();
    if (!/^[0-9a-fA-F]{64}$/.test(trimmed)) {
        throw new AppError({
            statusCode: 500,
            code: "INVALID_ENCRYPTION_KEY",
            message: "ENCRYPTION_KEY must be a 64-character hex string (32 bytes).",
            source: "SYSTEM",
        });
    }
    return Buffer.from(trimmed, "hex");
};

/**
 * Encrypts sensitive strings with AES-256-GCM when ENCRYPTION_KEY is configured.
 * Leaves undefined, empty strings, or already-encrypted values unchanged.
 */
export const encryptSecret = (
    plaintext: string | undefined,
    keyHex: string = config.encryptionKey
): string | undefined => {
    if (plaintext === undefined || plaintext === "") {
        return plaintext;
    }
    const trimmedKey = keyHex.trim();
    if (!trimmedKey || plaintext.startsWith(ENCRYPTED_PREFIX)) {
        return plaintext;
    }

    const key = parseKeyBuffer(trimmedKey);
    const iv = crypto.randomBytes(IV_LENGTH_BYTES);
    const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return `${ENCRYPTED_PREFIX}${iv.toString("base64")}:${authTag.toString("base64")}:${encrypted.toString("base64")}`;
};

/**
 * Decrypts AES-256-GCM encrypted secrets, passing through unencrypted legacy values unchanged.
 */
export const decryptSecret = (
    value: string | undefined,
    keyHex: string = config.encryptionKey
): string | undefined => {
    if (value === undefined || value === "" || !value.startsWith(ENCRYPTED_PREFIX)) {
        return value;
    }

    const trimmedKey = keyHex.trim();
    if (!trimmedKey) {
        throw new AppError({
            statusCode: 500,
            code: "ENCRYPTION_KEY_REQUIRED",
            message: "Encountered an encrypted secret in storage, but ENCRYPTION_KEY is not configured.",
            source: "SYSTEM",
        });
    }

    const payload = value.slice(ENCRYPTED_PREFIX.length);
    const parts = payload.split(":");
    if (parts.length !== 3 || !parts[0] || !parts[1] || !parts[2]) {
        throw new AppError({
            statusCode: 500,
            code: "SECRET_DECRYPTION_FAILED",
            message: "Stored encrypted secret has an invalid format.",
            source: "SYSTEM",
        });
    }

    try {
        const key = parseKeyBuffer(trimmedKey);
        const iv = Buffer.from(parts[0], "base64");
        const authTag = Buffer.from(parts[1], "base64");
        const ciphertext = Buffer.from(parts[2], "base64");

        const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
        decipher.setAuthTag(authTag);
        const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
        return decrypted.toString("utf8");
    } catch (err) {
        if (err instanceof AppError) {
            throw err;
        }
        throw new AppError({
            statusCode: 500,
            code: "SECRET_DECRYPTION_FAILED",
            message: "Failed to decrypt stored secret. Verify ENCRYPTION_KEY matches the key used to encrypt it.",
            source: "SYSTEM",
        });
    }
};
