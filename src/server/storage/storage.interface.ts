import { X509Certificate } from "crypto";
import { ApiErrorDetail, ApiWarningDetail } from "../utils/response";

/**
 * Standard ZATCA initial Previous Invoice Hash (PIH):
 * Base64 of SHA-256 hex/digest for "0" per ZATCA XML Implementation Standard.
 */
export const ZATCA_INITIAL_PIH =
    "NWZlY2ViNjZmZmM4NmYzOGQ5NTI3ODZjNmQ2OTZjNzljMmRiYzIzOWRkNGU5MWI0NjcyOWQ3M2EyN2ZiNTdlOQ==";

export type EgsLifecycleStatus =
    | "CREATED"
    | "COMPLIANCE_CSID_ISSUED"
    | "COMPLIANCE_FAILED"
    | "COMPLIANCE_PASSED"
    | "PRODUCTION_CSID_ACTIVE";

export type InvoiceCategoryType = "simplified" | "standard";
export type InvoiceDocumentType = "invoice" | "credit_note" | "debit_note";

export type InvoiceSubmissionStatus =
    | "PENDING"
    | "REPORTED"
    | "CLEARED"
    | "REJECTED"
    | "UPSTREAM_ERROR"
    | "SUBMISSION_UNKNOWN";

export interface EgsBusinessLocation {
    city: string;
    citySubdivision: string;
    street: string;
    plotIdentification: string;
    building: string;
    postalZone: string;
}

export interface EgsBusinessInfo {
    customId: string;
    model: string;
    crnNumber: string;
    vatName: string;
    vatNumber: string;
    branchName: string;
    branchIndustry: string;
    location: EgsBusinessLocation;
}

export interface ComplianceSampleResult {
    sampleId: string;
    label: string;
    invoiceType: InvoiceCategoryType;
    documentType: InvoiceDocumentType;
    uuid: string;
    icv: number;
    invoiceHash: string;
    passed: boolean;
    zatcaStatus: string;
    warnings: ApiWarningDetail[];
    errors: ApiErrorDetail[];
    zatcaResponse: any;
    checkedAt: string;
}

export interface StoredEgsRecord {
    egsId: string;
    uuid: string;
    environment: "sandbox";
    solutionName: string;
    businessInfo: EgsBusinessInfo;
    status: EgsLifecycleStatus;

    // Sensitive fields (never returned in API responses)
    privateKey?: string;
    csr?: string;
    complianceCertificate?: string;
    complianceSecret?: string;
    complianceRequestId?: string;
    complianceIssuedAt?: string;

    complianceResults: ComplianceSampleResult[];
    complianceCheckedAt?: string;

    productionCertificate?: string;
    productionSecret?: string;
    productionRequestId?: string;
    productionIssuedAt?: string;
    productionRenewedAt?: string;

    // Sequential invoice chain state (real invoices only, separate from compliance samples)
    currentIcv: number;
    lastInvoiceHash: string;
    blockedInvoiceId?: string | null;

    createdAt: string;
    updatedAt: string;
}

export interface StoredInvoiceRecord {
    invoiceId: string;
    egsId: string;
    uuid: string;
    invoiceNumber: string;
    invoiceType: InvoiceCategoryType;
    documentType: InvoiceDocumentType;
    icv: number;
    previousInvoiceHash: string;
    invoiceHash: string;
    qrCode: string;
    signedXml: string;
    clearedXml: string | null;
    requestPayload: any;
    zatcaStatus: InvoiceSubmissionStatus;
    warnings: ApiWarningDetail[];
    errors: ApiErrorDetail[];
    zatcaResponse: any;
    attemptCount: number;
    lastAttemptAt: string;
    createdAt: string;
    updatedAt: string;
}

export interface SandboxStorageData {
    egsUnits: Record<string, StoredEgsRecord>;
    invoices: Record<string, StoredInvoiceRecord>;
}

export interface SafeCertificateMetadata {
    issued: boolean;
    requestId?: string;
    issuedAt?: string;
    renewedAt?: string;
    validFrom?: string;
    validTo?: string;
    serialNumber?: string;
}

export interface PublicEgsView {
    egsId: string;
    uuid: string;
    environment: "sandbox";
    solutionName: string;
    status: EgsLifecycleStatus;
    businessInfo: EgsBusinessInfo;
    currentIcv: number;
    lastInvoiceHash: string;
    blockedInvoiceId: string | null;
    complianceSummary: {
        checkedAt: string | null;
        totalChecked: number;
        passedCount: number;
        failedCount: number;
        allPassed: boolean;
    };
    complianceCertificate: SafeCertificateMetadata;
    productionCertificate: SafeCertificateMetadata;
    createdAt: string;
    updatedAt: string;
}

const extractCertMetadata = (
    pem: string | undefined,
    meta: { requestId?: string; issuedAt?: string; renewedAt?: string }
): SafeCertificateMetadata => {
    if (!pem) {
        return { issued: false };
    }
    try {
        const cert = new X509Certificate(pem);
        return {
            issued: true,
            requestId: meta.requestId,
            issuedAt: meta.issuedAt,
            renewedAt: meta.renewedAt,
            validFrom: cert.validFrom,
            validTo: cert.validTo,
            serialNumber: cert.serialNumber,
        };
    } catch {
        return {
            issued: true,
            requestId: meta.requestId,
            issuedAt: meta.issuedAt,
            renewedAt: meta.renewedAt,
        };
    }
};

/**
 * Strips private keys, CSR, and secrets from an EGS record before returning to callers.
 */
export const toPublicEgsView = (record: StoredEgsRecord): PublicEgsView => {
    const totalChecked = record.complianceResults.length;
    const passedCount = record.complianceResults.filter((r) => r.passed).length;
    const failedCount = totalChecked - passedCount;

    return {
        egsId: record.egsId,
        uuid: record.uuid,
        environment: record.environment,
        solutionName: record.solutionName,
        status: record.status,
        businessInfo: record.businessInfo,
        currentIcv: record.currentIcv,
        lastInvoiceHash: record.lastInvoiceHash,
        blockedInvoiceId: record.blockedInvoiceId ?? null,
        complianceSummary: {
            checkedAt: record.complianceCheckedAt ?? null,
            totalChecked,
            passedCount,
            failedCount,
            allPassed: totalChecked > 0 && failedCount === 0,
        },
        complianceCertificate: extractCertMetadata(record.complianceCertificate, {
            requestId: record.complianceRequestId,
            issuedAt: record.complianceIssuedAt,
        }),
        productionCertificate: extractCertMetadata(record.productionCertificate, {
            requestId: record.productionRequestId,
            issuedAt: record.productionIssuedAt,
            renewedAt: record.productionRenewedAt,
        }),
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
    };
};

export interface IStorage {
    getEgsById(egsId: string): Promise<StoredEgsRecord | null>;
    listEgs(): Promise<StoredEgsRecord[]>;
    saveEgs(record: StoredEgsRecord): Promise<StoredEgsRecord>;
    updateEgs(
        egsId: string,
        updater: (current: StoredEgsRecord) => StoredEgsRecord
    ): Promise<StoredEgsRecord>;

    getInvoiceById(egsId: string, invoiceId: string): Promise<StoredInvoiceRecord | null>;
    listInvoicesByEgsId(egsId: string): Promise<StoredInvoiceRecord[]>;
    saveInvoice(record: StoredInvoiceRecord): Promise<StoredInvoiceRecord>;
    updateInvoice(
        egsId: string,
        invoiceId: string,
        updater: (current: StoredInvoiceRecord) => StoredInvoiceRecord
    ): Promise<StoredInvoiceRecord>;
}
