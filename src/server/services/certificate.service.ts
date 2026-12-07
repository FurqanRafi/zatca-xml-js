import { storage } from "../storage/json.storage";
import { PublicEgsView, toPublicEgsView } from "../storage/storage.interface";
import { withEgsLock } from "../utils/egs-lock";
import { AppError } from "../utils/response";
import { RenewProductionCsidInput } from "../validators/egs.schema";
import { createEgsInstance, getEgsRecordOrThrow } from "./egs.service";

export type ProductionCsidResult = PublicEgsView & {
    productionRequestId: string;
};

export const issueProductionCsid = async (egsId: string): Promise<ProductionCsidResult> => {
    return withEgsLock(egsId, async () => {
        const record = await getEgsRecordOrThrow(egsId);

        if (record.status === "PRODUCTION_CSID_ACTIVE") {
            throw new AppError({
                statusCode: 409,
                code: "PRODUCTION_CSID_ALREADY_ISSUED",
                message:
                    "EGS already has an active Production CSID. Use PATCH /api/v1/egs/:egsId/production-csid to renew it.",
                field: "egsId",
                source: "API",
            });
        }

        const allCompliancePassed =
            record.complianceResults.length > 0 &&
            record.complianceResults.every((r) => r.passed);

        if (record.status !== "COMPLIANCE_PASSED" || !allCompliancePassed) {
            throw new AppError({
                statusCode: 409,
                code: "COMPLIANCE_NOT_PASSED",
                message: `Cannot request Production CSID while EGS status is '${record.status}'. Run and pass compliance checks first.`,
                field: "egsId",
                source: "API",
            });
        }

        if (
            !record.complianceCertificate ||
            !record.complianceSecret ||
            !record.complianceRequestId
        ) {
            throw new AppError({
                statusCode: 409,
                code: "MISSING_COMPLIANCE_CREDENTIALS",
                message:
                    "EGS is missing Compliance CSID credentials required to request a Production CSID.",
                field: "egsId",
                source: "API",
            });
        }

        const egs = createEgsInstance(record);
        const productionRequestId = await egs.issueProductionCertificate(
            record.complianceRequestId
        );
        const info = egs.get();
        const now = new Date().toISOString();

        const updated = await storage.updateEgs(egsId, (current) => ({
            ...current,
            status: "PRODUCTION_CSID_ACTIVE",
            productionCertificate: info.production_certificate,
            productionSecret: info.production_api_secret,
            productionRequestId,
            productionIssuedAt: now,
            updatedAt: now,
        }));

        return {
            ...toPublicEgsView(updated),
            productionRequestId,
        };
    });
};

export const renewProductionCsid = async (
    egsId: string,
    input: RenewProductionCsidInput
): Promise<ProductionCsidResult> => {
    return withEgsLock(egsId, async () => {
        const record = await getEgsRecordOrThrow(egsId);

        if (
            record.status !== "PRODUCTION_CSID_ACTIVE" ||
            !record.productionCertificate ||
            !record.productionSecret
        ) {
            throw new AppError({
                statusCode: 409,
                code: "INVALID_EGS_STATE",
                message: `Cannot renew Production CSID while EGS status is '${record.status}'. Issue a Production CSID first.`,
                field: "egsId",
                source: "API",
            });
        }

        const egs = createEgsInstance(record);

        if (input.regenerateKeys) {
            try {
                await egs.generateNewKeysAndCSR(false, record.solutionName);
            } catch (err) {
                if (err instanceof AppError) {
                    throw err;
                }
                throw new AppError({
                    statusCode: 500,
                    code: "CSR_GENERATION_FAILED",
                    message:
                        err instanceof Error
                            ? err.message
                            : "Failed to generate keys and CSR for renewal.",
                    source: "SYSTEM",
                });
            }
        }

        const productionRequestId = await egs.renewProductionCertificate(input.otp);
        const info = egs.get();
        const now = new Date().toISOString();

        const updated = await storage.updateEgs(egsId, (current) => ({
            ...current,
            privateKey: info.private_key,
            csr: info.csr,
            productionCertificate: info.production_certificate,
            productionSecret: info.production_api_secret,
            productionRequestId,
            productionRenewedAt: now,
            updatedAt: now,
        }));

        return {
            ...toPublicEgsView(updated),
            productionRequestId,
        };
    });
};
