import { Request, Response, NextFunction } from "express";
import { config } from "../config";
import { sendError } from "../utils/response";

export const apiKeyMiddleware = (req: Request, res: Response, next: NextFunction): void => {
    if (!config.apiKey) {
        return next();
    }

    const providedKey = req.header("x-api-key");
    if (!providedKey || providedKey !== config.apiKey) {
        sendError(res, 401, [
            {
                code: "UNAUTHORIZED",
                message: "Missing or invalid x-api-key header.",
                field: "x-api-key",
                source: "API",
            },
        ]);
        return;
    }

    next();
};
