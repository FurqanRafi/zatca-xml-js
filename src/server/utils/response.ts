import { Response } from "express";

export interface ApiErrorDetail {
    code: string;
    message: string;
    field?: string;
    source: "API" | "ZATCA" | "SYSTEM";
}

export interface ApiWarningDetail {
    code?: string;
    category?: string;
    message: string;
    source?: "API" | "ZATCA";
}

export interface StandardApiResponse<T = unknown> {
    success: boolean;
    data: T | null;
    warnings: ApiWarningDetail[];
    errors: ApiErrorDetail[];
}

export class AppError extends Error {
    public readonly statusCode: number;
    public readonly code: string;
    public readonly field?: string;
    public readonly source: "API" | "ZATCA" | "SYSTEM";
    public readonly errors?: ApiErrorDetail[];
    public readonly warnings?: ApiWarningDetail[];

    constructor(opts: {
        statusCode: number;
        code: string;
        message: string;
        field?: string;
        source?: "API" | "ZATCA" | "SYSTEM";
        errors?: ApiErrorDetail[];
        warnings?: ApiWarningDetail[];
    }) {
        super(opts.message);
        this.name = "AppError";
        this.statusCode = opts.statusCode;
        this.code = opts.code;
        this.field = opts.field;
        this.source = opts.source ?? "API";
        this.errors = opts.errors;
        this.warnings = opts.warnings;
    }
}

export const sendSuccess = <T>(
    res: Response,
    data: T,
    statusCode: number = 200,
    warnings: ApiWarningDetail[] = []
): Response<StandardApiResponse<T>> => {
    return res.status(statusCode).json({
        success: true,
        data,
        warnings,
        errors: [],
    });
};

export const sendError = (
    res: Response,
    statusCode: number,
    errors: ApiErrorDetail[],
    warnings: ApiWarningDetail[] = []
): Response<StandardApiResponse<null>> => {
    return res.status(statusCode).json({
        success: false,
        data: null,
        warnings,
        errors,
    });
};
