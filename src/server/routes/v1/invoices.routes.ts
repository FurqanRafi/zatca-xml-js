import { Router } from "express";
import {
    createInvoice,
    getInvoice,
    listInvoices,
    retryInvoice,
} from "../../controllers/invoice.controller";
import { validateBody, validateParams } from "../../middleware/validate";
import { egsIdParamSchema } from "../../validators/egs.schema";
import {
    createInvoiceSchema,
    egsInvoiceParamsSchema,
    retryInvoiceSchema,
} from "../../validators/invoice.schema";

const invoicesRoutes = Router({ mergeParams: true });

invoicesRoutes.post(
    "/",
    validateParams(egsIdParamSchema),
    validateBody(createInvoiceSchema),
    createInvoice
);
invoicesRoutes.get("/", validateParams(egsIdParamSchema), listInvoices);
invoicesRoutes.get("/:invoiceId", validateParams(egsInvoiceParamsSchema), getInvoice);
invoicesRoutes.post(
    "/:invoiceId/retry",
    validateParams(egsInvoiceParamsSchema),
    validateBody(retryInvoiceSchema),
    retryInvoice
);

export default invoicesRoutes;
