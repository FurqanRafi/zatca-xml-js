import { z } from "zod";

const singleLineString = (fieldName: string, maxLength: number) =>
    z
        .string({ required_error: `${fieldName} is required` })
        .trim()
        .min(1, `${fieldName} is required`)
        .max(maxLength, `${fieldName} must be at most ${maxLength} characters`)
        .refine((val) => !/[\r\n]/.test(val), {
            message: `${fieldName} must not contain newline characters`,
        });

const isValidCalendarDate = (val: string): boolean => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(val)) {
        return false;
    }
    const [year, month, day] = val.split("-").map(Number);
    const dt = new Date(Date.UTC(year, month - 1, day));
    return (
        dt.getUTCFullYear() === year &&
        dt.getUTCMonth() === month - 1 &&
        dt.getUTCDate() === day
    );
};

const dateSchema = (fieldName: string) =>
    z
        .string({ required_error: `${fieldName} is required` })
        .trim()
        .refine(isValidCalendarDate, {
            message: `${fieldName} must be a valid YYYY-MM-DD calendar date`,
        });

const timeSchema = (fieldName: string) =>
    z
        .string({ required_error: `${fieldName} is required` })
        .trim()
        .regex(/^(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d$/, {
            message: `${fieldName} must be a valid HH:mm:ss time`,
        });

export const egsInvoiceParamsSchema = z.object({
    egsId: z.string().trim().min(1, "egsId is required"),
    invoiceId: z.string().trim().min(1, "invoiceId is required"),
});

export const listInvoicesQuerySchema = z.object({
    invoiceType: z.enum(["simplified", "standard"]).optional(),
    documentType: z.enum(["invoice", "credit_note", "debit_note"]).optional(),
    zatcaStatus: z
        .enum([
            "PENDING",
            "REPORTED",
            "CLEARED",
            "REJECTED",
            "UPSTREAM_ERROR",
            "SUBMISSION_UNKNOWN",
        ])
        .optional(),
});

export const retryInvoiceSchema = z
    .object({
        confirmResubmit: z.boolean().optional().default(false),
    })
    .optional()
    .default({ confirmResubmit: false });

const buyerSchema = z.object({
    name: singleLineString("buyer.name", 128),
    vatNumber: z
        .string()
        .trim()
        .regex(/^3\d{13}3$/, "buyer.vatNumber must be 15 digits starting and ending with 3")
        .optional()
        .nullable(),
    crnNumber: singleLineString("buyer.crnNumber", 20).optional().nullable(),
    schemeId: z.enum(["CRN", "NAT", "TIN", "IQA", "OTH"]).optional(),
    street: singleLineString("buyer.street", 128),
    building: z
        .string({ required_error: "buyer.building is required" })
        .trim()
        .regex(/^\d{4}$/, "buyer.building must be a 4-digit number"),
    plotIdentification: z
        .string()
        .trim()
        .regex(/^\d{4}$/, "buyer.plotIdentification must be a 4-digit number")
        .optional()
        .nullable(),
    citySubdivision: singleLineString("buyer.citySubdivision", 128),
    city: singleLineString("buyer.city", 128),
    postalZone: z
        .string({ required_error: "buyer.postalZone is required" })
        .trim()
        .regex(/^\d{5}$/, "buyer.postalZone must be a 5-digit postal code"),
    country: z
        .string()
        .trim()
        .toUpperCase()
        .regex(/^[A-Z]{2}$/, "buyer.country must be a 2-letter ISO country code")
        .optional()
        .default("SA"),
});

const referenceSchema = z.object({
    originalInvoiceNumber: singleLineString("reference.originalInvoiceNumber", 64),
    reason: singleLineString("reference.reason", 256),
});

const discountSchema = z.object({
    amount: z
        .number({ required_error: "discount.amount is required" })
        .finite("discount.amount must be finite")
        .min(0, "discount.amount must be >= 0"),
    reason: singleLineString("discount.reason", 128),
});

const lineItemSchema = z.object({
    id: singleLineString("lineItem.id", 32),
    name: singleLineString("lineItem.name", 256),
    quantity: z
        .number({ required_error: "lineItem.quantity is required" })
        .finite("lineItem.quantity must be finite")
        .gt(0, "lineItem.quantity must be greater than 0"),
    unitPrice: z
        .number({ required_error: "lineItem.unitPrice is required" })
        .finite("lineItem.unitPrice must be finite")
        .min(0, "lineItem.unitPrice must be >= 0"),
    vatPercent: z
        .number({ required_error: "lineItem.vatPercent is required" })
        .finite("lineItem.vatPercent must be finite")
        .min(0, "lineItem.vatPercent must be >= 0")
        .max(100, "lineItem.vatPercent must be <= 100"),
    vatCategory: z.enum(["S", "O"]).optional(),
    discounts: z.array(discountSchema).optional().default([]),
});

export const createInvoiceSchema = z
    .object({
        invoiceType: z.enum(["simplified", "standard"], {
            required_error: "invoiceType is required",
        }),
        documentType: z.enum(["invoice", "credit_note", "debit_note"]).default("invoice"),
        invoiceNumber: singleLineString("invoiceNumber", 64),
        issueDate: dateSchema("issueDate"),
        issueTime: timeSchema("issueTime"),
        supplyDate: dateSchema("supplyDate").optional().nullable(),
        paymentMethod: z
            .enum(["cash", "credit", "bank_account", "bank_card"])
            .default("cash"),
        buyer: buyerSchema.optional().nullable(),
        reference: referenceSchema.optional().nullable(),
        lineItems: z
            .array(lineItemSchema, { required_error: "lineItems is required" })
            .min(1, "At least one line item is required")
            .max(100, "At most 100 line items are allowed per invoice"),
    })
    .superRefine((data, ctx) => {
        if (data.invoiceType === "standard") {
            if (!data.buyer) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["buyer"],
                    message: "buyer is required for standard (B2B) invoices",
                });
            } else if (!data.buyer.vatNumber && !data.buyer.crnNumber) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["buyer", "vatNumber"],
                    message:
                        "buyer.vatNumber or buyer.crnNumber is required for standard (B2B) invoices",
                });
            }

            if (data.documentType === "invoice" && !data.supplyDate) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["supplyDate"],
                    message: "supplyDate is required for standard (B2B) invoices",
                });
            }
        }

        if (data.documentType === "credit_note" || data.documentType === "debit_note") {
            if (!data.reference) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["reference"],
                    message: `reference is required for ${data.documentType}`,
                });
            }
        } else if (data.reference) {
            ctx.addIssue({
                code: z.ZodIssueCode.custom,
                path: ["reference"],
                message: "reference is only applicable for credit_note or debit_note",
            });
        }

        data.lineItems.forEach((item, index) => {
            if (item.vatCategory === "S" && item.vatPercent === 0) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["lineItems", index, "vatPercent"],
                    message: "vatPercent must be greater than 0 when vatCategory is 'S'",
                });
            }
            if (item.vatCategory === "O" && item.vatPercent > 0) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["lineItems", index, "vatPercent"],
                    message: "vatPercent must be 0 when vatCategory is 'O'",
                });
            }

            const totalDiscounts = item.discounts.reduce((sum, d) => sum + d.amount, 0);
            const grossAmount = item.quantity * item.unitPrice;
            if (totalDiscounts > grossAmount) {
                ctx.addIssue({
                    code: z.ZodIssueCode.custom,
                    path: ["lineItems", index, "discounts"],
                    message: "Total item discounts cannot exceed quantity * unitPrice",
                });
            }
        });
    });

export type CreateInvoiceInput = z.infer<typeof createInvoiceSchema>;
export type EgsInvoiceParams = z.infer<typeof egsInvoiceParamsSchema>;
export type ListInvoicesQuery = z.infer<typeof listInvoicesQuerySchema>;
export type RetryInvoiceInput = z.infer<typeof retryInvoiceSchema>;
