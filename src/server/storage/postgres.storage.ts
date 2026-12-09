import { Pool } from "pg";
import { config } from "../config";
import { getPool } from "../db/pool";
import { assertValidSchemaName } from "../db/schema";
import { decryptSecret, encryptSecret } from "../utils/crypto";
import { AppError } from "../utils/response";
import {
    IStorage,
    StoredEgsRecord,
    StoredInvoiceRecord,
} from "./storage.interface";

const toIsoRequired = (val: Date | string): string => {
    return val instanceof Date ? val.toISOString() : String(val);
};

const toIsoOptional = (val: Date | string | null | undefined): string | undefined => {
    if (val === null || val === undefined) {
        return undefined;
    }
    return val instanceof Date ? val.toISOString() : String(val);
};

const mapPgWriteError = (err: any): never => {
    if (err?.code === "23505") {
        if (err?.constraint === "idx_egs_units_vat_custom_id") {
            throw new AppError({
                statusCode: 409,
                code: "EGS_ALREADY_EXISTS",
                message: "An EGS unit with this customId already exists for this VAT number.",
                field: "egs.customId",
                source: "API",
            });
        }
        if (err?.constraint === "idx_invoices_active_number") {
            throw new AppError({
                statusCode: 409,
                code: "DUPLICATE_INVOICE_NUMBER",
                message: "An active invoice with this invoiceNumber already exists for this EGS.",
                field: "invoiceNumber",
                source: "API",
            });
        }
        if (err?.constraint === "idx_invoices_active_icv") {
            throw new AppError({
                statusCode: 409,
                code: "DUPLICATE_ICV",
                message: "Concurrent ICV conflict detected for this EGS.",
                source: "SYSTEM",
            });
        }
    }
    throw err;
};

export class PostgresStorage implements IStorage {
    private readonly poolOverride?: Pool;
    private readonly schema: string;
    private readonly encryptionKey: string;

    constructor(
        pool?: Pool,
        schema: string = config.databaseSchema,
        encryptionKey: string = config.encryptionKey
    ) {
        this.poolOverride = pool;
        this.schema = assertValidSchemaName(schema);
        this.encryptionKey = encryptionKey;
    }

    private resolvePool(): Pool {
        return this.poolOverride ?? getPool();
    }

    private egsTable(): string {
        return `${this.schema}.egs_units`;
    }

    private invoicesTable(): string {
        return `${this.schema}.invoices`;
    }

    private rowToEgsRecord(row: any): StoredEgsRecord {
        return {
            egsId: row.egs_id,
            uuid: row.uuid,
            environment: row.environment,
            solutionName: row.solution_name,
            businessInfo: row.business_info,
            status: row.status,
            privateKey: decryptSecret(row.private_key ?? undefined, this.encryptionKey),
            csr: row.csr ?? undefined,
            complianceCertificate: row.compliance_certificate ?? undefined,
            complianceSecret: decryptSecret(
                row.compliance_secret ?? undefined,
                this.encryptionKey
            ),
            complianceRequestId: row.compliance_request_id ?? undefined,
            complianceIssuedAt: toIsoOptional(row.compliance_issued_at),
            complianceResults: Array.isArray(row.compliance_results)
                ? row.compliance_results
                : [],
            complianceCheckedAt: toIsoOptional(row.compliance_checked_at),
            productionCertificate: row.production_certificate ?? undefined,
            productionSecret: decryptSecret(
                row.production_secret ?? undefined,
                this.encryptionKey
            ),
            productionRequestId: row.production_request_id ?? undefined,
            productionIssuedAt: toIsoOptional(row.production_issued_at),
            productionRenewedAt: toIsoOptional(row.production_renewed_at),
            currentIcv: Number(row.current_icv),
            lastInvoiceHash: row.last_invoice_hash,
            blockedInvoiceId: row.blocked_invoice_id ?? null,
            createdAt: toIsoRequired(row.created_at),
            updatedAt: toIsoRequired(row.updated_at),
        };
    }

    private egsRecordToParams(record: StoredEgsRecord): unknown[] {
        return [
            record.egsId,
            record.uuid,
            record.environment,
            record.solutionName,
            record.businessInfo.vatNumber,
            record.businessInfo.customId,
            JSON.stringify(record.businessInfo),
            record.status,
            encryptSecret(record.privateKey, this.encryptionKey) ?? null,
            record.csr ?? null,
            record.complianceCertificate ?? null,
            encryptSecret(record.complianceSecret, this.encryptionKey) ?? null,
            record.complianceRequestId ?? null,
            record.complianceIssuedAt ?? null,
            JSON.stringify(record.complianceResults ?? []),
            record.complianceCheckedAt ?? null,
            record.productionCertificate ?? null,
            encryptSecret(record.productionSecret, this.encryptionKey) ?? null,
            record.productionRequestId ?? null,
            record.productionIssuedAt ?? null,
            record.productionRenewedAt ?? null,
            record.currentIcv,
            record.lastInvoiceHash,
            record.blockedInvoiceId ?? null,
            record.createdAt,
            record.updatedAt,
        ];
    }

    private rowToInvoiceRecord(row: any): StoredInvoiceRecord {
        return {
            invoiceId: row.invoice_id,
            egsId: row.egs_id,
            uuid: row.uuid,
            invoiceNumber: row.invoice_number,
            invoiceType: row.invoice_type,
            documentType: row.document_type,
            icv: Number(row.icv),
            previousInvoiceHash: row.previous_invoice_hash,
            invoiceHash: row.invoice_hash,
            qrCode: row.qr_code,
            signedXml: row.signed_xml,
            clearedXml: row.cleared_xml ?? null,
            requestPayload: row.request_payload,
            zatcaStatus: row.zatca_status,
            warnings: Array.isArray(row.warnings) ? row.warnings : [],
            errors: Array.isArray(row.errors) ? row.errors : [],
            zatcaResponse: row.zatca_response ?? null,
            attemptCount: Number(row.attempt_count),
            lastAttemptAt: toIsoRequired(row.last_attempt_at),
            createdAt: toIsoRequired(row.created_at),
            updatedAt: toIsoRequired(row.updated_at),
        };
    }

    private invoiceRecordToParams(record: StoredInvoiceRecord): unknown[] {
        return [
            record.invoiceId,
            record.egsId,
            record.uuid,
            record.invoiceNumber,
            record.invoiceType,
            record.documentType,
            record.icv,
            record.previousInvoiceHash,
            record.invoiceHash,
            record.qrCode,
            record.signedXml,
            record.clearedXml ?? null,
            JSON.stringify(record.requestPayload ?? {}),
            record.zatcaStatus,
            JSON.stringify(record.warnings ?? []),
            JSON.stringify(record.errors ?? []),
            record.zatcaResponse !== undefined && record.zatcaResponse !== null
                ? JSON.stringify(record.zatcaResponse)
                : null,
            record.attemptCount,
            record.lastAttemptAt,
            record.createdAt,
            record.updatedAt,
        ];
    }

    async getEgsById(egsId: string): Promise<StoredEgsRecord | null> {
        const res = await this.resolvePool().query(
            `SELECT * FROM ${this.egsTable()} WHERE egs_id = $1 LIMIT 1`,
            [egsId]
        );
        if (res.rows.length === 0) {
            return null;
        }
        return this.rowToEgsRecord(res.rows[0]);
    }

    async listEgs(): Promise<StoredEgsRecord[]> {
        const res = await this.resolvePool().query(
            `SELECT * FROM ${this.egsTable()} ORDER BY created_at DESC`
        );
        return res.rows.map((row) => this.rowToEgsRecord(row));
    }

    async saveEgs(record: StoredEgsRecord): Promise<StoredEgsRecord> {
        const sql = `
            INSERT INTO ${this.egsTable()} (
                egs_id, uuid, environment, solution_name, vat_number, custom_id, business_info,
                status, private_key, csr, compliance_certificate, compliance_secret,
                compliance_request_id, compliance_issued_at, compliance_results, compliance_checked_at,
                production_certificate, production_secret, production_request_id, production_issued_at,
                production_renewed_at, current_icv, last_invoice_hash, blocked_invoice_id,
                created_at, updated_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6, $7::jsonb,
                $8, $9, $10, $11, $12,
                $13, $14, $15::jsonb, $16,
                $17, $18, $19, $20,
                $21, $22, $23, $24,
                $25, $26
            )
            ON CONFLICT (egs_id) DO UPDATE SET
                uuid = EXCLUDED.uuid,
                environment = EXCLUDED.environment,
                solution_name = EXCLUDED.solution_name,
                vat_number = EXCLUDED.vat_number,
                custom_id = EXCLUDED.custom_id,
                business_info = EXCLUDED.business_info,
                status = EXCLUDED.status,
                private_key = EXCLUDED.private_key,
                csr = EXCLUDED.csr,
                compliance_certificate = EXCLUDED.compliance_certificate,
                compliance_secret = EXCLUDED.compliance_secret,
                compliance_request_id = EXCLUDED.compliance_request_id,
                compliance_issued_at = EXCLUDED.compliance_issued_at,
                compliance_results = EXCLUDED.compliance_results,
                compliance_checked_at = EXCLUDED.compliance_checked_at,
                production_certificate = EXCLUDED.production_certificate,
                production_secret = EXCLUDED.production_secret,
                production_request_id = EXCLUDED.production_request_id,
                production_issued_at = EXCLUDED.production_issued_at,
                production_renewed_at = EXCLUDED.production_renewed_at,
                current_icv = EXCLUDED.current_icv,
                last_invoice_hash = EXCLUDED.last_invoice_hash,
                blocked_invoice_id = EXCLUDED.blocked_invoice_id,
                updated_at = EXCLUDED.updated_at
        `;
        try {
            await this.resolvePool().query(sql, this.egsRecordToParams(record));
            return record;
        } catch (err) {
            return mapPgWriteError(err);
        }
    }

    async updateEgs(
        egsId: string,
        updater: (current: StoredEgsRecord) => StoredEgsRecord
    ): Promise<StoredEgsRecord> {
        const client = await this.resolvePool().connect();
        try {
            await client.query("BEGIN");
            const selectRes = await client.query(
                `SELECT * FROM ${this.egsTable()} WHERE egs_id = $1 FOR UPDATE`,
                [egsId]
            );
            if (selectRes.rows.length === 0) {
                throw new AppError({
                    statusCode: 404,
                    code: "EGS_NOT_FOUND",
                    message: `EGS '${egsId}' was not found.`,
                    field: "egsId",
                    source: "API",
                });
            }

            const existing = this.rowToEgsRecord(selectRes.rows[0]);
            const updated = updater(existing);
            const params = this.egsRecordToParams(updated);

            await client.query(
                `UPDATE ${this.egsTable()} SET
                    uuid = $2,
                    environment = $3,
                    solution_name = $4,
                    vat_number = $5,
                    custom_id = $6,
                    business_info = $7::jsonb,
                    status = $8,
                    private_key = $9,
                    csr = $10,
                    compliance_certificate = $11,
                    compliance_secret = $12,
                    compliance_request_id = $13,
                    compliance_issued_at = $14,
                    compliance_results = $15::jsonb,
                    compliance_checked_at = $16,
                    production_certificate = $17,
                    production_secret = $18,
                    production_request_id = $19,
                    production_issued_at = $20,
                    production_renewed_at = $21,
                    current_icv = $22,
                    last_invoice_hash = $23,
                    blocked_invoice_id = $24,
                    created_at = $25,
                    updated_at = $26
                WHERE egs_id = $1`,
                params
            );

            await client.query("COMMIT");
            return updated;
        } catch (err) {
            await client.query("ROLLBACK").catch(() => {});
            return mapPgWriteError(err);
        } finally {
            client.release();
        }
    }

    async getInvoiceById(
        egsId: string,
        invoiceId: string
    ): Promise<StoredInvoiceRecord | null> {
        const res = await this.resolvePool().query(
            `SELECT * FROM ${this.invoicesTable()} WHERE invoice_id = $1 AND egs_id = $2 LIMIT 1`,
            [invoiceId, egsId]
        );
        if (res.rows.length === 0) {
            return null;
        }
        return this.rowToInvoiceRecord(res.rows[0]);
    }

    async listInvoicesByEgsId(egsId: string): Promise<StoredInvoiceRecord[]> {
        const res = await this.resolvePool().query(
            `SELECT * FROM ${this.invoicesTable()} WHERE egs_id = $1 ORDER BY icv ASC, created_at ASC`,
            [egsId]
        );
        return res.rows.map((row) => this.rowToInvoiceRecord(row));
    }

    async saveInvoice(record: StoredInvoiceRecord): Promise<StoredInvoiceRecord> {
        const sql = `
            INSERT INTO ${this.invoicesTable()} (
                invoice_id, egs_id, uuid, invoice_number, invoice_type, document_type,
                icv, previous_invoice_hash, invoice_hash, qr_code, signed_xml, cleared_xml,
                request_payload, zatca_status, warnings, errors, zatca_response,
                attempt_count, last_attempt_at, created_at, updated_at
            ) VALUES (
                $1, $2, $3, $4, $5, $6,
                $7, $8, $9, $10, $11, $12,
                $13::jsonb, $14, $15::jsonb, $16::jsonb, $17::jsonb,
                $18, $19, $20, $21
            )
            ON CONFLICT (invoice_id) DO UPDATE SET
                egs_id = EXCLUDED.egs_id,
                uuid = EXCLUDED.uuid,
                invoice_number = EXCLUDED.invoice_number,
                invoice_type = EXCLUDED.invoice_type,
                document_type = EXCLUDED.document_type,
                icv = EXCLUDED.icv,
                previous_invoice_hash = EXCLUDED.previous_invoice_hash,
                invoice_hash = EXCLUDED.invoice_hash,
                qr_code = EXCLUDED.qr_code,
                signed_xml = EXCLUDED.signed_xml,
                cleared_xml = EXCLUDED.cleared_xml,
                request_payload = EXCLUDED.request_payload,
                zatca_status = EXCLUDED.zatca_status,
                warnings = EXCLUDED.warnings,
                errors = EXCLUDED.errors,
                zatca_response = EXCLUDED.zatca_response,
                attempt_count = EXCLUDED.attempt_count,
                last_attempt_at = EXCLUDED.last_attempt_at,
                updated_at = EXCLUDED.updated_at
        `;
        try {
            await this.resolvePool().query(sql, this.invoiceRecordToParams(record));
            return record;
        } catch (err) {
            return mapPgWriteError(err);
        }
    }

    async updateInvoice(
        egsId: string,
        invoiceId: string,
        updater: (current: StoredInvoiceRecord) => StoredInvoiceRecord
    ): Promise<StoredInvoiceRecord> {
        const client = await this.resolvePool().connect();
        try {
            await client.query("BEGIN");
            const selectRes = await client.query(
                `SELECT * FROM ${this.invoicesTable()} WHERE invoice_id = $1 AND egs_id = $2 FOR UPDATE`,
                [invoiceId, egsId]
            );
            if (selectRes.rows.length === 0) {
                throw new AppError({
                    statusCode: 404,
                    code: "INVOICE_NOT_FOUND",
                    message: `Invoice '${invoiceId}' was not found for EGS '${egsId}'.`,
                    field: "invoiceId",
                    source: "API",
                });
            }

            const existing = this.rowToInvoiceRecord(selectRes.rows[0]);
            const updated = updater(existing);
            const params = this.invoiceRecordToParams(updated);

            await client.query(
                `UPDATE ${this.invoicesTable()} SET
                    uuid = $3,
                    invoice_number = $4,
                    invoice_type = $5,
                    document_type = $6,
                    icv = $7,
                    previous_invoice_hash = $8,
                    invoice_hash = $9,
                    qr_code = $10,
                    signed_xml = $11,
                    cleared_xml = $12,
                    request_payload = $13::jsonb,
                    zatca_status = $14,
                    warnings = $15::jsonb,
                    errors = $16::jsonb,
                    zatca_response = $17::jsonb,
                    attempt_count = $18,
                    last_attempt_at = $19,
                    created_at = $20,
                    updated_at = $21
                WHERE invoice_id = $1 AND egs_id = $2`,
                params
            );

            await client.query("COMMIT");
            return updated;
        } catch (err) {
            await client.query("ROLLBACK").catch(() => {});
            return mapPgWriteError(err);
        } finally {
            client.release();
        }
    }
}
