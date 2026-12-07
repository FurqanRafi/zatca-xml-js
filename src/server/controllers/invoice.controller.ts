import { Request, Response, NextFunction } from "express";
import * as invoiceService from "../services/invoice.service";
import { sendSuccess } from "../utils/response";
import { EgsIdParams } from "../validators/egs.schema";
import {
    CreateInvoiceInput,
    EgsInvoiceParams,
    listInvoicesQuerySchema,
    RetryInvoiceInput,
} from "../validators/invoice.schema";

export const createInvoice = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const result = await invoiceService.createAndSubmitInvoice(
            egsId,
            req.body as CreateInvoiceInput
        );

        if (result.success) {
            sendSuccess(res, result.invoice, result.httpStatus, result.warnings);
            return;
        }

        res.status(result.httpStatus).json({
            success: false,
            data: result.invoice,
            warnings: result.warnings,
            errors: result.errors,
        });
    } catch (err) {
        next(err);
    }
};

export const listInvoices = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId } = req.params as unknown as EgsIdParams;
        const query = listInvoicesQuerySchema.parse(req.query);
        const items = await invoiceService.listInvoices(egsId, query);
        sendSuccess(res, { items, total: items.length }, 200);
    } catch (err) {
        next(err);
    }
};

export const getInvoice = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId, invoiceId } = req.params as unknown as EgsInvoiceParams;
        const invoice = await invoiceService.getInvoiceById(egsId, invoiceId);
        sendSuccess(res, invoice, 200);
    } catch (err) {
        next(err);
    }
};

export const retryInvoice = async (
    req: Request,
    res: Response,
    next: NextFunction
): Promise<void> => {
    try {
        const { egsId, invoiceId } = req.params as unknown as EgsInvoiceParams;
        const result = await invoiceService.retryInvoiceSubmission(
            egsId,
            invoiceId,
            (req.body as RetryInvoiceInput) ?? { confirmResubmit: false }
        );

        if (result.success) {
            sendSuccess(res, result.invoice, result.httpStatus, result.warnings);
            return;
        }

        res.status(result.httpStatus).json({
            success: false,
            data: result.invoice,
            warnings: result.warnings,
            errors: result.errors,
        });
    } catch (err) {
        next(err);
    }
};
