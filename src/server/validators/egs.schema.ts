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

export const egsIdParamSchema = z.object({
    egsId: z.string().trim().min(1, "egsId is required"),
});

export const egsLocationSchema = z.object({
    city: singleLineString("city", 128),
    citySubdivision: singleLineString("citySubdivision", 128),
    street: singleLineString("street", 128),
    plotIdentification: z
        .string({ required_error: "plotIdentification is required" })
        .trim()
        .regex(/^\d{4}$/, "plotIdentification must be a 4-digit number"),
    building: z
        .string({ required_error: "building is required" })
        .trim()
        .regex(/^\d{4}$/, "building must be a 4-digit number"),
    postalZone: z
        .string({ required_error: "postalZone is required" })
        .trim()
        .regex(/^\d{5}$/, "postalZone must be a 5-digit Saudi postal code"),
});

export const createEgsSchema = z.object({
    otp: z
        .string({ required_error: "otp is required" })
        .trim()
        .regex(/^\d{6}$/, "otp must be a 6-digit number"),
    solutionName: singleLineString("solutionName", 64),
    egs: z.object({
        customId: singleLineString("customId", 64),
        model: singleLineString("model", 64),
        crnNumber: singleLineString("crnNumber", 20),
        vatName: singleLineString("vatName", 128),
        vatNumber: z
            .string({ required_error: "vatNumber is required" })
            .trim()
            .regex(/^3\d{13}3$/, "vatNumber must be 15 digits starting and ending with 3"),
        branchName: singleLineString("branchName", 128),
        branchIndustry: singleLineString("branchIndustry", 128),
        location: egsLocationSchema,
    }),
});

export const renewProductionCsidSchema = z.object({
    otp: z
        .string({ required_error: "otp is required" })
        .trim()
        .regex(/^\d{6}$/, "otp must be a 6-digit number"),
    regenerateKeys: z.boolean().optional().default(true),
});

export type CreateEgsInput = z.infer<typeof createEgsSchema>;
export type EgsIdParams = z.infer<typeof egsIdParamSchema>;
export type RenewProductionCsidInput = z.infer<typeof renewProductionCsidSchema>;
