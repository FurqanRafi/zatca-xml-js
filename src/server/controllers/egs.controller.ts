import { Request, Response, NextFunction } from "express";
import * as certificateService from "../services/certificate.service";
import * as complianceService from "../services/compliance.service";
import * as egsService from "../services/egs.service";
import { sendSuccess } from "../utils/response";
import {
    CreateEgsInput,
    EgsIdParams,
    RenewProductionCsidInput,
} from "../validators/egs.schema";

export const createEgs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const result = await egsService.createAndOnboardEgs(req.body as CreateEgsInput);
        sendSuccess(res, result, 201);
    } catch (err) {
        next(err);
    }
};

export const listEgs = async (_req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const items = await egsService.listEgs();
        sendSuccess(res, { items, total: items.length }, 200);
    } catch (err) {
        next(err);
    }
};

export const getEgs = async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const result = await egsService.getEgsById(egsId);
        sendSuccess(res, result, 200);
    } catch (err) {
        next(err);
    }
};

export const runComplianceChecks = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const { report, warnings, errors } = await complianceService.runComplianceChecks(egsId);

        if (report.summary.allPassed) {
            sendSuccess(res, report, 200, warnings);
            return;
        }

        res.status(422).json({
            success: false,
            data: report,
            warnings,
            errors,
        });
    } catch (err) {
        next(err);
    }
};

export const getComplianceResults = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const report = await complianceService.getComplianceResults(egsId);
        sendSuccess(res, report, 200);
    } catch (err) {
        next(err);
    }
};

export const issueProductionCsid = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const result = await certificateService.issueProductionCsid(egsId);
        sendSuccess(res, result, 200);
    } catch (err) {
        next(err);
    }
};

export const renewProductionCsid = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const result = await certificateService.renewProductionCsid(
            egsId,
            req.body as RenewProductionCsidInput
        );
        sendSuccess(res, result, 200);
    } catch (err) {
        next(err);
    }
};
