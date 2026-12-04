import { Request, Response, NextFunction } from "express";
import { ZodSchema, ZodError } from "zod";
import { ApiErrorDetail, sendError } from "../utils/response";

export const formatZodError = (err: ZodError): ApiErrorDetail[] => {
    return err.issues.map((issue) => ({
        code: "VALIDATION_ERROR",
        message: issue.message,
        field: issue.path.length > 0 ? issue.path.join(".") : undefined,
        source: "API",
    }));
};

export const validateBody = <T>(schema: ZodSchema<T>) => {
    return (req: Request, res: Response, next: NextFunction): void => {
        const result = schema.safeParse(req.body);
        if (!result.success) {
            sendError(res, 400, formatZodError(result.error));
            return;
        }
        req.body = result.data;
        next();
    };
};

export const validateParams = <T>(schema: ZodSchema<T>) => {
    return (req: Request, res: Response, next: NextFunction): void => {
        const result = schema.safeParse(req.params);
        if (!result.success) {
            sendError(res, 400, formatZodError(result.error));
            return;
        }
        req.params = result.data as any;
        next();
    };
};
