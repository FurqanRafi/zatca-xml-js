import {
    ZATCACustomerInfo,
    ZATCAInvoiceTypes,
    ZATCAPaymentMethods,
    ZATCASimplifiedInvoiceLineItem,
    ZATCASimplifiedInvoiceProps,
    ZATCATaxInvoice,
} from "../../zatca/ZATCASimplifiedTaxInvoice";
import { ZATCAApiError } from "../../zatca/api";
import { extractZatcaMessages } from "../middleware/error-handler";
import { storage } from "../storage/json.storage";
import {
    ComplianceSampleResult,
    EgsLifecycleStatus,
    InvoiceCategoryType,
    InvoiceDocumentType,
    StoredEgsRecord,
    ZATCA_INITIAL_PIH,
} from "../storage/storage.interface";
import { withEgsLock } from "../utils/egs-lock";
import { ApiErrorDetail, ApiWarningDetail, AppError } from "../utils/response";
import { createEgsInstance, getEgsRecordOrThrow } from "./egs.service";

export interface ComplianceReportResult {
    egsId: string;
    status: EgsLifecycleStatus;
    checkedAt: string | null;
    summary: {
        totalChecked: number;
        passedCount: number;
        failedCount: number;
        allPassed: boolean;
    };
    results: ComplianceSampleResult[];
}

interface ComplianceSampleDescriptor {
    sampleId: string;
    label: string;
    invoiceType: InvoiceCategoryType;
    documentType: InvoiceDocumentType;
    serialNumber: string;
    paymentMethod: ZATCAPaymentMethods;
    customer?: ZATCACustomerInfo;
    supplyDate?: string;
    cancelation?: {
        canceled_invoice_number: string;
        payment_method: ZATCAPaymentMethods;
        cancelation_type: ZATCAInvoiceTypes;
        reason: string;
    };
}

const buildComplianceReport = (
    egsId: string,
    status: EgsLifecycleStatus,
    checkedAt: string | null,
    results: ComplianceSampleResult[]
): ComplianceReportResult => {
    const totalChecked = results.length;
    const passedCount = results.filter((r) => r.passed).length;
    const failedCount = totalChecked - passedCount;

    return {
        egsId,
        status,
        checkedAt,
        summary: {
            totalChecked,
            passedCount,
            failedCount,
            allPassed: totalChecked > 0 && failedCount === 0,
        },
        results,
    };
};

const validateComplianceEligibility = (record: StoredEgsRecord): void => {
    if (record.status === "PRODUCTION_CSID_ACTIVE") {
        throw new AppError({
            statusCode: 409,
            code: "INVALID_EGS_STATE",
            message:
                "EGS already has an active Production CSID; compliance checks are only allowed before Production CSID issuance.",
            field: "egsId",
            source: "API",
        });
    }

    if (
        record.status === "CREATED" ||
        !record.complianceCertificate ||
        !record.complianceSecret ||
        !record.privateKey
    ) {
        throw new AppError({
            statusCode: 409,
            code: "INVALID_EGS_STATE",
            message: "EGS does not have a valid Compliance CSID yet.",
            field: "egsId",
            source: "API",
        });
    }
};

export const runComplianceChecks = async (
    egsId: string
): Promise<{
    report: ComplianceReportResult;
    warnings: ApiWarningDetail[];
    errors: ApiErrorDetail[];
}> => {
    return withEgsLock(egsId, async () => {
        const record = await getEgsRecordOrThrow(egsId);
        validateComplianceEligibility(record);

        const egs = createEgsInstance(record);
        const egsUnitInfo = egs.get();

        const sampleBuyer: ZATCACustomerInfo = {
            VAT_name: "Compliance Test Buyer LLC",
            VAT_number:
                record.businessInfo.vatNumber === "399999999800003"
                    ? "399999999700003"
                    : "399999999800003",
            CRN_number: "1010010001",
            street: "Prince Sultan Road",
            building: "1111",
            plot_identification: "2222",
            city_subdivision: "Al-Murooj",
            city: "Riyadh",
            postal_zone: "12222",
            country: "SA",
        };

        const sampleLineItems: ZATCASimplifiedInvoiceLineItem[] = [
            {
                id: "1",
                name: "Compliance Sample Item",
                quantity: 1,
                tax_exclusive_price: 100,
                VAT_percent: 0.15,
            },
        ];

        const nowIso = new Date().toISOString();
        const issueDate = nowIso.slice(0, 10);
        const issueTime = nowIso.slice(11, 19);

        const samples: ComplianceSampleDescriptor[] = [
            {
                sampleId: "simplified_invoice",
                label: "Simplified Tax Invoice",
                invoiceType: "simplified",
                documentType: "invoice",
                serialNumber: "COMP-SIMP-INV-001",
                paymentMethod: ZATCAPaymentMethods.CASH,
            },
            {
                sampleId: "simplified_credit_note",
                label: "Simplified Credit Note",
                invoiceType: "simplified",
                documentType: "credit_note",
                serialNumber: "COMP-SIMP-CN-002",
                paymentMethod: ZATCAPaymentMethods.CASH,
                cancelation: {
                    canceled_invoice_number: "COMP-SIMP-INV-001",
                    payment_method: ZATCAPaymentMethods.CASH,
                    cancelation_type: ZATCAInvoiceTypes.CREDIT_NOTE,
                    reason: "Compliance test simplified credit note",
                },
            },
            {
                sampleId: "simplified_debit_note",
                label: "Simplified Debit Note",
                invoiceType: "simplified",
                documentType: "debit_note",
                serialNumber: "COMP-SIMP-DN-003",
                paymentMethod: ZATCAPaymentMethods.CASH,
                cancelation: {
                    canceled_invoice_number: "COMP-SIMP-INV-001",
                    payment_method: ZATCAPaymentMethods.CASH,
                    cancelation_type: ZATCAInvoiceTypes.DEBIT_NOTE,
                    reason: "Compliance test simplified debit note",
                },
            },
            {
                sampleId: "standard_invoice",
                label: "Standard Tax Invoice",
                invoiceType: "standard",
                documentType: "invoice",
                serialNumber: "COMP-STD-INV-004",
                paymentMethod: ZATCAPaymentMethods.BANK_CARD,
                customer: sampleBuyer,
                supplyDate: issueDate,
            },
            {
                sampleId: "standard_credit_note",
                label: "Standard Credit Note",
                invoiceType: "standard",
                documentType: "credit_note",
                serialNumber: "COMP-STD-CN-005",
                paymentMethod: ZATCAPaymentMethods.BANK_CARD,
                customer: sampleBuyer,
                supplyDate: issueDate,
                cancelation: {
                    canceled_invoice_number: "COMP-STD-INV-004",
                    payment_method: ZATCAPaymentMethods.BANK_CARD,
                    cancelation_type: ZATCAInvoiceTypes.CREDIT_NOTE,
                    reason: "Compliance test standard credit note",
                },
            },
            {
                sampleId: "standard_debit_note",
                label: "Standard Debit Note",
                invoiceType: "standard",
                documentType: "debit_note",
                serialNumber: "COMP-STD-DN-006",
                paymentMethod: ZATCAPaymentMethods.BANK_CARD,
                customer: sampleBuyer,
                supplyDate: issueDate,
                cancelation: {
                    canceled_invoice_number: "COMP-STD-INV-004",
                    payment_method: ZATCAPaymentMethods.BANK_CARD,
                    cancelation_type: ZATCAInvoiceTypes.DEBIT_NOTE,
                    reason: "Compliance test standard debit note",
                },
            },
        ];

        const results: ComplianceSampleResult[] = [];
        const allWarnings: ApiWarningDetail[] = [];
        const allErrors: ApiErrorDetail[] = [];

        // Keep compliance sample ICV/PIH chain isolated from real invoice counters.
        let samplePih = ZATCA_INITIAL_PIH;

        for (let index = 0; index < samples.length; index++) {
            const sample = samples[index];
            const icv = index + 1;

            const props: ZATCASimplifiedInvoiceProps = {
                egs_info: egsUnitInfo,
                invoice_category: sample.invoiceType,
                invoice_counter_number: icv,
                invoice_serial_number: sample.serialNumber,
                issue_date: issueDate,
                issue_time: issueTime,
                supply_date: sample.supplyDate,
                payment_method: sample.paymentMethod,
                customer: sample.customer,
                previous_invoice_hash: samplePih,
                line_items: sampleLineItems,
                cancelation: sample.cancelation,
            };

            const invoice = new ZATCATaxInvoice({ props });
            const invoiceUuid = invoice.getUUID();
            const signed = egs.signInvoice(invoice, false);
            samplePih = signed.invoice_hash;

            let passed = false;
            let zatcaStatus = "UNKNOWN";
            let sampleWarnings: ApiWarningDetail[] = [];
            let sampleErrors: ApiErrorDetail[] = [];
            let zatcaResponse: any = null;

            try {
                zatcaResponse = await egs.checkInvoiceCompliance(
                    signed.signed_invoice_string,
                    signed.invoice_hash,
                    invoiceUuid
                );
                const parsed = extractZatcaMessages(zatcaResponse);
                sampleWarnings = parsed.warnings;
                sampleErrors = parsed.errors;

                const statusFromType =
                    sample.invoiceType === "simplified"
                        ? zatcaResponse?.reportingStatus
                        : zatcaResponse?.clearanceStatus;
                zatcaStatus =
                    statusFromType ?? zatcaResponse?.validationResults?.status ?? "UNKNOWN";

                const statusOk =
                    sample.invoiceType === "simplified"
                        ? zatcaResponse?.reportingStatus === "REPORTED"
                        : zatcaResponse?.clearanceStatus === "CLEARED";
                const validationStatus = zatcaResponse?.validationResults?.status;
                const validationOk =
                    validationStatus === "PASS" || validationStatus === "WARNING";

                passed = Boolean(statusOk && validationOk && sampleErrors.length === 0);
            } catch (err) {
                if (err instanceof ZATCAApiError) {
                    const parsed = extractZatcaMessages(err.zatcaResponse);
                    sampleWarnings = parsed.warnings;
                    sampleErrors = parsed.errors;
                    if (sampleErrors.length === 0) {
                        sampleErrors.push({
                            code: "ZATCA_COMPLIANCE_FAILED",
                            message: err.message,
                            field: sample.sampleId,
                            source: "ZATCA",
                        });
                    }
                    zatcaStatus =
                        err.zatcaResponse?.reportingStatus ??
                        err.zatcaResponse?.clearanceStatus ??
                        err.zatcaResponse?.validationResults?.status ??
                        "FAILED";
                    zatcaResponse = err.zatcaResponse ?? {
                        message: err.message,
                        httpStatus: err.statusCode,
                    };
                } else {
                    sampleErrors = [
                        {
                            code: "COMPLIANCE_SAMPLE_ERROR",
                            message: err instanceof Error ? err.message : "Unknown error",
                            field: sample.sampleId,
                            source: "SYSTEM",
                        },
                    ];
                    zatcaStatus = "ERROR";
                    zatcaResponse = null;
                }
                passed = false;
            }

            allWarnings.push(...sampleWarnings);
            allErrors.push(...sampleErrors);

            results.push({
                sampleId: sample.sampleId,
                label: sample.label,
                invoiceType: sample.invoiceType,
                documentType: sample.documentType,
                uuid: invoiceUuid,
                icv,
                invoiceHash: signed.invoice_hash,
                passed,
                zatcaStatus,
                warnings: sampleWarnings,
                errors: sampleErrors,
                zatcaResponse,
                checkedAt: new Date().toISOString(),
            });
        }

        const checkedAt = new Date().toISOString();
        const failedCount = results.filter((r) => !r.passed).length;
        const allPassed = results.length > 0 && failedCount === 0;
        const nextStatus: EgsLifecycleStatus = allPassed
            ? "COMPLIANCE_PASSED"
            : "COMPLIANCE_FAILED";

        await storage.updateEgs(egsId, (current) => ({
            ...current,
            status: nextStatus,
            complianceResults: results,
            complianceCheckedAt: checkedAt,
            updatedAt: checkedAt,
        }));

        return {
            report: buildComplianceReport(egsId, nextStatus, checkedAt, results),
            warnings: allWarnings,
            errors: allErrors,
        };
    });
};

export const getComplianceResults = async (egsId: string): Promise<ComplianceReportResult> => {
    const record = await getEgsRecordOrThrow(egsId);
    return buildComplianceReport(
        record.egsId,
        record.status,
        record.complianceCheckedAt ?? null,
        record.complianceResults
    );
};
