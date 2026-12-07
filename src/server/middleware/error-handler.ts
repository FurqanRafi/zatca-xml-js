import { Request, Response, NextFunction } from "express";
import { ZodError } from "zod";
import { ZATCAApiError } from "../../zatca/api";
import { ApiErrorDetail, ApiWarningDetail, AppError, sendError } from "../utils/response";
import { formatZodError } from "./validate";

export const extractZatcaMessages = (
    zatcaData: any
): { errors: ApiErrorDetail[]; warnings: ApiWarningDetail[] } => {
    const errors: ApiErrorDetail[] = [];
    const warnings: ApiWarningDetail[] = [];

    if (!zatcaData || typeof zatcaData !== "object") {
        return { errors, warnings };
    }

    const validationResults = zatcaData.validationResults;
    if (validationResults) {
        if (Array.isArray(validationResults.errorMessages)) {
            for (const msg of validationResults.errorMessages) {
                errors.push({
                    code: msg.code || "ZATCA_VALIDATION_ERROR",
                    message: msg.message || JSON.stringify(msg),
                    field: msg.category || undefined,
                    source: "ZATCA",
                });
            }
        }
        if (Array.isArray(validationResults.warningMessages)) {
            for (const msg of validationResults.warningMessages) {
                warnings.push({
                    code: msg.code,
                    category: msg.category,
                    message: msg.message || JSON.stringify(msg),
                    source: "ZATCA",
                });
            }
        }
    }

    if (Array.isArray(zatcaData.errors)) {
        for (const msg of zatcaData.errors) {
            errors.push({
                code: msg.code || "ZATCA_ERROR",
                message: msg.message || JSON.stringify(msg),
                source: "ZATCA",
            });
        }
    }

    if (errors.length === 0 && typeof zatcaData.message === "string") {
        errors.push({
            code: zatcaData.code || "ZATCA_ERROR",
            message: zatcaData.message,
            source: "ZATCA",
        });
    }

    return { errors, warnings };
};

export const notFoundHandler = (req: Request, res: Response): void => {
    sendError(res, 404, [
        {
            code: "ROUTE_NOT_FOUND",
            message: `Route not found: ${req.method} ${req.originalUrl}`,
            source: "API",
        },
    ]);
};

export const errorHandler = (
    err: unknown,
    _req: Request,
    res: Response,
    _next: NextFunction
): void => {
    // Malformed JSON body from express.json()
    if (err instanceof SyntaxError && "body" in err) {
        sendError(res, 400, [
            {
                code: "INVALID_JSON",
                message: "Malformed JSON in request body.",
                source: "API",
            },
        ]);
        return;
    }

    if (err instanceof ZodError) {
        sendError(res, 400, formatZodError(err));
        return;
    }

    if (err instanceof AppError) {
        const errorList: ApiErrorDetail[] = err.errors ?? [
            {
                code: err.code,
                message: err.message,
                field: err.field,
                source: err.source,
            },
        ];
        sendError(res, err.statusCode, errorList, err.warnings ?? []);
        return;
    }

    if (err instanceof ZATCAApiError) {
        const { errors, warnings } = extractZatcaMessages(err.zatcaResponse);
        const upstreamStatus = err.statusCode;

        let httpStatus = 502;
        if (!upstreamStatus && err.message.toLowerCase().includes("timeout")) {
            httpStatus = 504;
        } else if (upstreamStatus === 400 || upstreamStatus === 422) {
            httpStatus = 422;
        }

        if (errors.length === 0) {
            errors.push({
                code: httpStatus === 504 ? "ZATCA_TIMEOUT" : "ZATCA_UPSTREAM_ERROR",
                message: err.message,
                source: "ZATCA",
            });
        }

        sendError(res, httpStatus, errors, warnings);
        return;
    }

    const message = err instanceof Error ? err.message : "Unexpected internal server error.";
    sendError(res, 500, [
        {
            code: "INTERNAL_SERVER_ERROR",
            message,
            source: "SYSTEM",
        },
    ]);
};
