import { v4 as uuidv4 } from "uuid";
import { EGS, EGSUnitInfo } from "../../zatca/egs";
import { config } from "../config";
import { storage } from "../storage/json.storage";
import {
    PublicEgsView,
    StoredEgsRecord,
    toPublicEgsView,
    ZATCA_INITIAL_PIH,
} from "../storage/storage.interface";
import { withEgsLock } from "../utils/egs-lock";
import { AppError } from "../utils/response";
import { CreateEgsInput } from "../validators/egs.schema";

export type CreateEgsResult = PublicEgsView & {
    complianceRequestId: string;
};

/**
 * Maps a persisted EGS record to the ZATCA library's EGSUnitInfo structure.
 */
export const toZatcaEgsUnitInfo = (record: StoredEgsRecord): EGSUnitInfo => {
    return {
        uuid: record.uuid,
        custom_id: record.businessInfo.customId,
        model: record.businessInfo.model,
        CRN_number: record.businessInfo.crnNumber,
        VAT_name: record.businessInfo.vatName,
        VAT_number: record.businessInfo.vatNumber,
        branch_name: record.businessInfo.branchName,
        branch_industry: record.businessInfo.branchIndustry,
        invoice_type: "1100",
        location: {
            city: record.businessInfo.location.city,
            city_subdivision: record.businessInfo.location.citySubdivision,
            street: record.businessInfo.location.street,
            plot_identification: record.businessInfo.location.plotIdentification,
            building: record.businessInfo.location.building,
            postal_zone: record.businessInfo.location.postalZone,
        },
        private_key: record.privateKey,
        csr: record.csr,
        compliance_certificate: record.complianceCertificate,
        compliance_api_secret: record.complianceSecret,
        compliance_request_id: record.complianceRequestId,
        production_certificate: record.productionCertificate,
        production_api_secret: record.productionSecret,
        production_request_id: record.productionRequestId,
    };
};

export const createEgsInstance = (record: StoredEgsRecord): EGS => {
    return new EGS(toZatcaEgsUnitInfo(record), config.zatcaSandboxUrl);
};

export const getEgsRecordOrThrow = async (egsId: string): Promise<StoredEgsRecord> => {
    const record = await storage.getEgsById(egsId);
    if (!record) {
        throw new AppError({
            statusCode: 404,
            code: "EGS_NOT_FOUND",
            message: `EGS '${egsId}' was not found.`,
            field: "egsId",
            source: "API",
        });
    }
    return record;
};

export const createAndOnboardEgs = async (input: CreateEgsInput): Promise<CreateEgsResult> => {
    const lockKey = `onboard:${input.egs.vatNumber}:${input.egs.customId.toLowerCase()}`;

    return withEgsLock(lockKey, async () => {
        const existingUnits = await storage.listEgs();
        const existing = existingUnits.find(
            (r) =>
                r.businessInfo.vatNumber === input.egs.vatNumber &&
                r.businessInfo.customId.toLowerCase() === input.egs.customId.toLowerCase()
        );
        if (existing) {
            throw new AppError({
                statusCode: 409,
                code: "EGS_ALREADY_EXISTS",
                message: `An EGS unit with customId '${input.egs.customId}' already exists for VAT number '${input.egs.vatNumber}' (existing egsId: '${existing.egsId}'). Use a unique customId for a new EGS device.`,
                field: "egs.customId",
                source: "API",
            });
        }

        const egsId = `egs_${uuidv4()}`;
        const uuid = uuidv4();

        const initialUnitInfo: EGSUnitInfo = {
            uuid,
            custom_id: input.egs.customId,
            model: input.egs.model,
            CRN_number: input.egs.crnNumber,
            VAT_name: input.egs.vatName,
            VAT_number: input.egs.vatNumber,
            branch_name: input.egs.branchName,
            branch_industry: input.egs.branchIndustry,
            invoice_type: "1100",
            location: {
                city: input.egs.location.city,
                city_subdivision: input.egs.location.citySubdivision,
                street: input.egs.location.street,
                plot_identification: input.egs.location.plotIdentification,
                building: input.egs.location.building,
                postal_zone: input.egs.location.postalZone,
            },
        };

        const egs = new EGS(initialUnitInfo, config.zatcaSandboxUrl);

        try {
            await egs.generateNewKeysAndCSR(false, input.solutionName);
        } catch (err) {
            if (err instanceof AppError) {
                throw err;
            }
            throw new AppError({
                statusCode: 500,
                code: "CSR_GENERATION_FAILED",
                message: err instanceof Error ? err.message : "Failed to generate keys and CSR.",
                source: "SYSTEM",
            });
        }

        const complianceRequestId = await egs.issueComplianceCertificate(input.otp);
        const info = egs.get();
        const now = new Date().toISOString();

        const record: StoredEgsRecord = {
            egsId,
            uuid,
            environment: "sandbox",
            solutionName: input.solutionName,
            businessInfo: input.egs,
            status: "COMPLIANCE_CSID_ISSUED",
            privateKey: info.private_key,
            csr: info.csr,
            complianceCertificate: info.compliance_certificate,
            complianceSecret: info.compliance_api_secret,
            complianceRequestId,
            complianceIssuedAt: now,
            complianceResults: [],
            currentIcv: 0,
            lastInvoiceHash: ZATCA_INITIAL_PIH,
            blockedInvoiceId: null,
            createdAt: now,
            updatedAt: now,
        };

        await storage.saveEgs(record);

        return {
            ...toPublicEgsView(record),
            complianceRequestId,
        };
    });
};

export const getEgsById = async (egsId: string): Promise<PublicEgsView> => {
    const record = await getEgsRecordOrThrow(egsId);
    return toPublicEgsView(record);
};

export const listEgs = async (): Promise<PublicEgsView[]> => {
    const records = await storage.listEgs();
    return records
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map(toPublicEgsView);
};
