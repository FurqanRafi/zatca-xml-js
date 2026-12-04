import fs from "fs/promises";
import { existsSync } from "fs";
import path from "path";
import { config } from "../config";
import { AppError } from "../utils/response";
import { withStorageFileLock } from "../utils/egs-lock";
import {
    IStorage,
    SandboxStorageData,
    StoredEgsRecord,
    StoredInvoiceRecord,
} from "./storage.interface";

const createEmptyData = (): SandboxStorageData => ({
    egsUnits: {},
    invoices: {},
});

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export class JsonStorage implements IStorage {
    private readonly filePath: string;

    constructor(filePath: string = config.storageFile) {
        this.filePath = path.resolve(filePath);
    }

    private async ensureDirectory(): Promise<void> {
        const dir = path.dirname(this.filePath);
        if (!existsSync(dir)) {
            await fs.mkdir(dir, { recursive: true });
        }
    }

    private async readDataUnsafe(): Promise<SandboxStorageData> {
        if (!existsSync(this.filePath)) {
            return createEmptyData();
        }

        const raw = await fs.readFile(this.filePath, "utf8");
        if (!raw.trim()) {
            return createEmptyData();
        }

        let parsed: any;
        try {
            parsed = JSON.parse(raw);
        } catch (err: any) {
            throw new AppError({
                statusCode: 500,
                code: "STORAGE_CORRUPTED",
                message: `Local JSON storage file is invalid JSON (${this.filePath}): ${err.message}`,
                source: "SYSTEM",
            });
        }

        if (!parsed || typeof parsed !== "object") {
            return createEmptyData();
        }

        return {
            egsUnits: parsed.egsUnits && typeof parsed.egsUnits === "object" ? parsed.egsUnits : {},
            invoices: parsed.invoices && typeof parsed.invoices === "object" ? parsed.invoices : {},
        };
    }

    /**
     * Writes updates atomically using a temporary file in the same directory + rename.
     * Includes a brief retry for Windows EPERM/EBUSY transient locks.
     */
    private async writeDataUnsafe(data: SandboxStorageData): Promise<void> {
        await this.ensureDirectory();

        const tempFile = `${this.filePath}.${process.pid}.${Date.now()}.${Math.random()
            .toString(36)
            .slice(2, 8)}.tmp`;
        const serialized = JSON.stringify(data, null, 2);

        await fs.writeFile(tempFile, serialized, { encoding: "utf8", mode: 0o600 });

        let lastErr: any;
        for (let attempt = 0; attempt < 3; attempt++) {
            try {
                await fs.rename(tempFile, this.filePath);
                return;
            } catch (err: any) {
                lastErr = err;
                if (err?.code === "EPERM" || err?.code === "EBUSY" || err?.code === "EACCES") {
                    await sleep(25 * (attempt + 1));
                    continue;
                }
                break;
            }
        }

        await fs.unlink(tempFile).catch(() => {});
        throw new AppError({
            statusCode: 500,
            code: "STORAGE_WRITE_ERROR",
            message: `Failed to write storage file: ${lastErr?.message ?? "Unknown error"}`,
            source: "SYSTEM",
        });
    }

    async getEgsById(egsId: string): Promise<StoredEgsRecord | null> {
        const data = await this.readDataUnsafe();
        return data.egsUnits[egsId] ?? null;
    }

    async listEgs(): Promise<StoredEgsRecord[]> {
        const data = await this.readDataUnsafe();
        return Object.values(data.egsUnits);
    }

    async saveEgs(record: StoredEgsRecord): Promise<StoredEgsRecord> {
        return withStorageFileLock(this.filePath, async () => {
            const data = await this.readDataUnsafe();
            data.egsUnits[record.egsId] = record;
            await this.writeDataUnsafe(data);
            return record;
        });
    }

    async updateEgs(
        egsId: string,
        updater: (current: StoredEgsRecord) => StoredEgsRecord
    ): Promise<StoredEgsRecord> {
        return withStorageFileLock(this.filePath, async () => {
            const data = await this.readDataUnsafe();
            const existing = data.egsUnits[egsId];
            if (!existing) {
                throw new AppError({
                    statusCode: 404,
                    code: "EGS_NOT_FOUND",
                    message: `EGS '${egsId}' was not found.`,
                    field: "egsId",
                    source: "API",
                });
            }
            const updated = updater(existing);
            data.egsUnits[egsId] = updated;
            await this.writeDataUnsafe(data);
            return updated;
        });
    }

    async getInvoiceById(egsId: string, invoiceId: string): Promise<StoredInvoiceRecord | null> {
        const data = await this.readDataUnsafe();
        const inv = data.invoices[invoiceId];
        if (!inv || inv.egsId !== egsId) {
            return null;
        }
        return inv;
    }

    async listInvoicesByEgsId(egsId: string): Promise<StoredInvoiceRecord[]> {
        const data = await this.readDataUnsafe();
        return Object.values(data.invoices)
            .filter((inv) => inv.egsId === egsId)
            .sort((a, b) => a.icv - b.icv);
    }

    async saveInvoice(record: StoredInvoiceRecord): Promise<StoredInvoiceRecord> {
        return withStorageFileLock(this.filePath, async () => {
            const data = await this.readDataUnsafe();
            data.invoices[record.invoiceId] = record;
            await this.writeDataUnsafe(data);
            return record;
        });
    }

    async updateInvoice(
        egsId: string,
        invoiceId: string,
        updater: (current: StoredInvoiceRecord) => StoredInvoiceRecord
    ): Promise<StoredInvoiceRecord> {
        return withStorageFileLock(this.filePath, async () => {
            const data = await this.readDataUnsafe();
            const existing = data.invoices[invoiceId];
            if (!existing || existing.egsId !== egsId) {
                throw new AppError({
                    statusCode: 404,
                    code: "INVOICE_NOT_FOUND",
                    message: `Invoice '${invoiceId}' was not found for EGS '${egsId}'.`,
                    field: "invoiceId",
                    source: "API",
                });
            }
            const updated = updater(existing);
            data.invoices[invoiceId] = updated;
            await this.writeDataUnsafe(data);
            return updated;
        });
    }
}

export const storage: IStorage = new JsonStorage();
