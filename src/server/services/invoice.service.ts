import { v4 as uuidv4 } from "uuid";
import { EGS } from "../../zatca/egs";
import { ZATCAApiError } from "../../zatca/api";
import { ZATCATaxInvoice } from "../../zatca/ZATCASimplifiedTaxInvoice";
import { extractQrFromXml, mapCreateInvoiceToZatcaProps } from "../mappers/invoice.mapper";
import { extractZatcaMessages } from "../middleware/error-handler";
import { storage } from "../storage/json.storage";
import {
    InvoiceCategoryType,
    InvoiceSubmissionStatus,
    StoredEgsRecord,
    StoredInvoiceRecord,
    ZATCA_INITIAL_PIH,
} from "../storage/storage.interface";
import { withEgsLock } from "../utils/egs-lock";
import { ApiErrorDetail, ApiWarningDetail, AppError } from "../utils/response";
import {
    CreateInvoiceInput,
    ListInvoicesQuery,
    RetryInvoiceInput,
} from "../validators/invoice.schema";
import { createEgsInstance, getEgsRecordOrThrow } from "./egs.service";

export interface InvoiceActionResult {
    httpStatus: number;
    success: boolean;
    invoice: StoredInvoiceRecord;
    warnings: ApiWarningDetail[];
    errors: ApiErrorDetail[];
}

interface ZatcaSubmissionOutcome {
    zatcaStatus: InvoiceSubmissionStatus;
    httpStatus: number;
    clearedXml: string | null;
    qrCodeOverride: string | null;
    warnings: ApiWarningDetail[];
    errors: ApiErrorDetail[];
    zatcaResponse: any;
}

const isTimeoutError = (err: ZATCAApiError): boolean => {
    return (
        !err.statusCode &&
        /timeout|econnaborted|etimedout|socket hang up/i.test(err.message)
    );
};

const assertEgsReadyForInvoicing = (record: StoredEgsRecord): void => {
    if (
        record.status !== "PRODUCTION_CSID_ACTIVE" ||
        !record.productionCertificate ||
        !record.productionSecret ||
        !record.privateKey
    ) {
        throw new AppError({
            statusCode: 409,
            code: "EGS_NOT_READY_FOR_INVOICING",
            message: `EGS '${record.egsId}' is in status '${record.status}'. Complete onboarding, compliance, and Production CSID issuance first.`,
            field: "egsId",
            source: "API",
        });
    }
};

const submitSignedInvoiceToZatca = async (
    egs: EGS,
    invoiceType: InvoiceCategoryType,
    signedXml: string,
    invoiceHash: string,
    uuid: string
): Promise<ZatcaSubmissionOutcome> => {
    try {
        const zatcaRes =
            invoiceType === "simplified"
                ? await egs.reportInvoice(signedXml, invoiceHash, uuid)
                : await egs.clearInvoice(signedXml, invoiceHash, uuid);

        const { errors, warnings } = extractZatcaMessages(zatcaRes);

        if (invoiceType === "simplified") {
            const accepted = zatcaRes?.reportingStatus === "REPORTED" && errors.length === 0;
            if (accepted) {
                return {
                    zatcaStatus: "REPORTED",
                    httpStatus: 200,
                    clearedXml: null,
                    qrCodeOverride: null,
                    warnings,
                    errors: [],
                    zatcaResponse: zatcaRes,
                };
            }
            return {
                zatcaStatus: "REJECTED",
                httpStatus: 422,
                clearedXml: null,
                qrCodeOverride: null,
                warnings,
                errors:
                    errors.length > 0
                        ? errors
                        : [
                              {
                                  code: "ZATCA_REPORTING_REJECTED",
                                  message: `ZATCA did not report invoice (reportingStatus=${zatcaRes?.reportingStatus ?? "UNKNOWN"}).`,
                                  source: "ZATCA",
                              },
                          ],
                zatcaResponse: zatcaRes,
            };
        }

        const accepted = zatcaRes?.clearanceStatus === "CLEARED" && errors.length === 0;
        if (accepted) {
            const clearedXml =
                typeof zatcaRes?.clearedInvoice === "string" && zatcaRes.clearedInvoice.length > 0
                    ? Buffer.from(zatcaRes.clearedInvoice, "base64").toString("utf8")
                    : null;
            const qrCodeOverride = clearedXml ? extractQrFromXml(clearedXml) : null;

            return {
                zatcaStatus: "CLEARED",
                httpStatus: 200,
                clearedXml,
                qrCodeOverride,
                warnings,
                errors: [],
                zatcaResponse: zatcaRes,
            };
        }

        return {
            zatcaStatus: "REJECTED",
            httpStatus: 422,
            clearedXml: null,
            qrCodeOverride: null,
            warnings,
            errors:
                errors.length > 0
                    ? errors
                    : [
                          {
                              code: "ZATCA_CLEARANCE_REJECTED",
                              message: `ZATCA did not clear invoice (clearanceStatus=${zatcaRes?.clearanceStatus ?? "UNKNOWN"}).`,
                              source: "ZATCA",
                          },
                      ],
            zatcaResponse: zatcaRes,
        };
    } catch (err) {
        if (err instanceof ZATCAApiError) {
            const { errors, warnings } = extractZatcaMessages(err.zatcaResponse);
            const zatcaResponse = err.zatcaResponse ?? {
                message: err.message,
                httpStatus: err.statusCode,
            };

            if (err.statusCode === 400 || err.statusCode === 422) {
                return {
                    zatcaStatus: "REJECTED",
                    httpStatus: 422,
                    clearedXml: null,
                    qrCodeOverride: null,
                    warnings,
                    errors:
                        errors.length > 0
                            ? errors
                            : [
                                  {
                                      code: "ZATCA_VALIDATION_ERROR",
                                      message: err.message,
                                      source: "ZATCA",
                                  },
                              ],
                    zatcaResponse,
                };
            }

            if (isTimeoutError(err)) {
                return {
                    zatcaStatus: "SUBMISSION_UNKNOWN",
                    httpStatus: 504,
                    clearedXml: null,
                    qrCodeOverride: null,
                    warnings,
                    errors:
                        errors.length > 0
                            ? errors
                            : [
                                  {
                                      code: "ZATCA_TIMEOUT",
                                      message: err.message,
                                      source: "ZATCA",
                                  },
                              ],
                    zatcaResponse,
                };
            }

            return {
                zatcaStatus: "UPSTREAM_ERROR",
                httpStatus: 502,
                clearedXml: null,
                qrCodeOverride: null,
                warnings,
                errors:
                    errors.length > 0
                        ? errors
                        : [
                              {
                                  code: "ZATCA_UPSTREAM_ERROR",
                                  message: err.message,
                                  source: "ZATCA",
                              },
                          ],
                zatcaResponse,
            };
        }

        const message = err instanceof Error ? err.message : "Unexpected submission failure.";
        return {
            zatcaStatus: "UPSTREAM_ERROR",
            httpStatus: 502,
            clearedXml: null,
            qrCodeOverride: null,
            warnings: [],
            errors: [
                {
                    code: "ZATCA_UPSTREAM_ERROR",
                    message,
                    source: "SYSTEM",
                },
            ],
            zatcaResponse: { message },
        };
    }
};

const syncEgsChainState = async (
    egsId: string,
    icv: number,
    invoiceHash: string,
    invoiceId: string,
    status: InvoiceSubmissionStatus
): Promise<void> => {
    const now = new Date().toISOString();
    await storage.updateEgs(egsId, (current) => {
        if (status === "REPORTED" || status === "CLEARED") {
            return {
                ...current,
                currentIcv: Math.max(current.currentIcv, icv),
                lastInvoiceHash: invoiceHash,
                blockedInvoiceId: null,
                updatedAt: now,
            };
        }
        if (status === "REJECTED") {
            return {
                ...current,
                blockedInvoiceId: current.blockedInvoiceId === invoiceId ? null : current.blockedInvoiceId ?? null,
                updatedAt: now,
            };
        }
        return {
            ...current,
            blockedInvoiceId: invoiceId,
            updatedAt: now,
        };
    });
};

export const createAndSubmitInvoice = async (
    egsId: string,
    input: CreateInvoiceInput
): Promise<InvoiceActionResult> => {
    return withEgsLock(egsId, async () => {
        const record = await getEgsRecordOrThrow(egsId);
        assertEgsReadyForInvoicing(record);

        if (record.blockedInvoiceId) {
            throw new AppError({
                statusCode: 409,
                code: "EGS_INVOICE_CHAIN_BLOCKED",
                message: `EGS '${egsId}' has an unresolved invoice '${record.blockedInvoiceId}'. Reconcile/retry it before creating a new invoice.`,
                field: "egsId",
                source: "API",
            });
        }

        if (input.buyer?.vatNumber && input.buyer.vatNumber === record.businessInfo.vatNumber) {
            throw new AppError({
                statusCode: 400,
                code: "INVALID_BUYER_VAT",
                message: "Buyer VAT number cannot be identical to the seller VAT number.",
                field: "buyer.vatNumber",
                source: "API",
            });
        }

        const existingInvoices = await storage.listInvoicesByEgsId(egsId);
        const duplicate = existingInvoices.find(
            (inv) =>
                inv.zatcaStatus !== "REJECTED" &&
                inv.invoiceNumber.toLowerCase() === input.invoiceNumber.toLowerCase()
        );
        if (duplicate) {
            throw new AppError({
                statusCode: 409,
                code: "DUPLICATE_INVOICE_NUMBER",
                message: `Invoice number '${input.invoiceNumber}' already exists for EGS '${egsId}' (invoiceId: '${duplicate.invoiceId}').`,
                field: "invoiceNumber",
                source: "API",
            });
        }

        const nextIcv = record.currentIcv + 1;
        const previousInvoiceHash = record.lastInvoiceHash || ZATCA_INITIAL_PIH;
        const invoiceId = `inv_${uuidv4()}`;
        const invoiceUuid = uuidv4();

        const egs = createEgsInstance(record);
        const props = mapCreateInvoiceToZatcaProps({
            input,
            egsUnitInfo: egs.get(),
            invoiceUuid,
            icv: nextIcv,
            previousInvoiceHash,
        });

        let signed: { signed_invoice_string: string; invoice_hash: string; qr: string };
        try {
            const invoice = new ZATCATaxInvoice({ props });
            signed = egs.signInvoice(invoice, true);
        } catch (err) {
            if (err instanceof AppError) {
                throw err;
            }
            throw new AppError({
                statusCode: 400,
                code: "INVOICE_GENERATION_FAILED",
                message:
                    err instanceof Error
                        ? err.message
                        : "Failed to build or sign invoice XML.",
                source: "API",
            });
        }

        const now = new Date().toISOString();
        const initialRecord: StoredInvoiceRecord = {
            invoiceId,
            egsId,
            uuid: invoiceUuid,
            invoiceNumber: input.invoiceNumber,
            invoiceType: input.invoiceType,
            documentType: input.documentType,
            icv: nextIcv,
            previousInvoiceHash,
            invoiceHash: signed.invoice_hash,
            qrCode: signed.qr,
            signedXml: signed.signed_invoice_string,
            clearedXml: null,
            requestPayload: input,
            zatcaStatus: "PENDING",
            warnings: [],
            errors: [],
            zatcaResponse: null,
            attemptCount: 1,
            lastAttemptAt: now,
            createdAt: now,
            updatedAt: now,
        };

        await storage.saveInvoice(initialRecord);

        const outcome = await submitSignedInvoiceToZatca(
            egs,
            input.invoiceType,
            signed.signed_invoice_string,
            signed.invoice_hash,
            invoiceUuid
        );

        const finishedAt = new Date().toISOString();
        const updatedInvoice = await storage.updateInvoice(egsId, invoiceId, (current) => ({
            ...current,
            zatcaStatus: outcome.zatcaStatus,
            clearedXml: outcome.clearedXml,
            qrCode: outcome.qrCodeOverride ?? current.qrCode,
            warnings: outcome.warnings,
            errors: outcome.errors,
            zatcaResponse: outcome.zatcaResponse,
            updatedAt: finishedAt,
        }));

        await syncEgsChainState(
            egsId,
            nextIcv,
            signed.invoice_hash,
            invoiceId,
            outcome.zatcaStatus
        );

        const accepted =
            outcome.zatcaStatus === "REPORTED" || outcome.zatcaStatus === "CLEARED";

        return {
            httpStatus: accepted ? 201 : outcome.httpStatus,
            success: accepted,
            invoice: updatedInvoice,
            warnings: outcome.warnings,
            errors: outcome.errors,
        };
    });
};

export const listInvoices = async (
    egsId: string,
    query: ListInvoicesQuery
): Promise<StoredInvoiceRecord[]> => {
    await getEgsRecordOrThrow(egsId);
    const items = await storage.listInvoicesByEgsId(egsId);

    return items.filter((inv) => {
        if (query.invoiceType && inv.invoiceType !== query.invoiceType) {
            return false;
        }
        if (query.documentType && inv.documentType !== query.documentType) {
            return false;
        }
        if (query.zatcaStatus && inv.zatcaStatus !== query.zatcaStatus) {
            return false;
        }
        return true;
    });
};

export const getInvoiceById = async (
    egsId: string,
    invoiceId: string
): Promise<StoredInvoiceRecord> => {
    await getEgsRecordOrThrow(egsId);
    const invoice = await storage.getInvoiceById(egsId, invoiceId);
    if (!invoice) {
        throw new AppError({
            statusCode: 404,
            code: "INVOICE_NOT_FOUND",
            message: `Invoice '${invoiceId}' was not found for EGS '${egsId}'.`,
            field: "invoiceId",
            source: "API",
        });
    }
    return invoice;
};

export const retryInvoiceSubmission = async (
    egsId: string,
    invoiceId: string,
    input: RetryInvoiceInput
): Promise<InvoiceActionResult> => {
    return withEgsLock(egsId, async () => {
        const record = await getEgsRecordOrThrow(egsId);
        assertEgsReadyForInvoicing(record);

        const invoice = await storage.getInvoiceById(egsId, invoiceId);
        if (!invoice) {
            throw new AppError({
                statusCode: 404,
                code: "INVOICE_NOT_FOUND",
                message: `Invoice '${invoiceId}' was not found for EGS '${egsId}'.`,
                field: "invoiceId",
                source: "API",
            });
        }

        if (invoice.zatcaStatus === "REPORTED" || invoice.zatcaStatus === "CLEARED") {
            throw new AppError({
                statusCode: 409,
                code: "INVOICE_ALREADY_SUBMITTED",
                message: `Invoice '${invoiceId}' is already '${invoice.zatcaStatus}' and cannot be retried.`,
                field: "invoiceId",
                source: "API",
            });
        }

        if (invoice.zatcaStatus === "REJECTED") {
            throw new AppError({
                statusCode: 409,
                code: "INVOICE_REJECTED_NOT_RETRYABLE",
                message: `Invoice '${invoiceId}' was rejected by ZATCA. Create a corrected invoice instead of retrying the rejected XML.`,
                field: "invoiceId",
                source: "API",
            });
        }

        if (invoice.zatcaStatus === "SUBMISSION_UNKNOWN" && !input.confirmResubmit) {
            throw new AppError({
                statusCode: 409,
                code: "RECONCILIATION_REQUIRED",
                message:
                    "Previous submission timed out with status SUBMISSION_UNKNOWN. Verify on ZATCA portal whether it succeeded, or pass { \"confirmResubmit\": true } to explicitly resubmit.",
                field: "confirmResubmit",
                source: "API",
            });
        }

        const egs = createEgsInstance(record);
        const attemptAt = new Date().toISOString();

        const outcome = await submitSignedInvoiceToZatca(
            egs,
            invoice.invoiceType,
            invoice.signedXml,
            invoice.invoiceHash,
            invoice.uuid
        );

        const finishedAt = new Date().toISOString();
        const updatedInvoice = await storage.updateInvoice(egsId, invoiceId, (current) => ({
            ...current,
            zatcaStatus: outcome.zatcaStatus,
            clearedXml: outcome.clearedXml,
            qrCode: outcome.qrCodeOverride ?? current.qrCode,
            warnings: outcome.warnings,
            errors: outcome.errors,
            zatcaResponse: outcome.zatcaResponse,
            attemptCount: current.attemptCount + 1,
            lastAttemptAt: attemptAt,
            updatedAt: finishedAt,
        }));

        await syncEgsChainState(
            egsId,
            invoice.icv,
            invoice.invoiceHash,
            invoiceId,
            outcome.zatcaStatus
        );

        const accepted =
            outcome.zatcaStatus === "REPORTED" || outcome.zatcaStatus === "CLEARED";

        return {
            httpStatus: accepted ? 200 : outcome.httpStatus,
            success: accepted,
            invoice: updatedInvoice,
            warnings: outcome.warnings,
            errors: outcome.errors,
        };
    });
};
