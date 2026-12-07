import { Router } from "express";
import {
    createEgs,
    getComplianceResults,
    getEgs,
    issueProductionCsid,
    listEgs,
    renewProductionCsid,
    runComplianceChecks,
} from "../../controllers/egs.controller";
import { validateBody, validateParams } from "../../middleware/validate";
import {
    createEgsSchema,
    egsIdParamSchema,
    renewProductionCsidSchema,
} from "../../validators/egs.schema";

const egsRoutes = Router();

egsRoutes.post("/", validateBody(createEgsSchema), createEgs);
egsRoutes.get("/", listEgs);
egsRoutes.get("/:egsId", validateParams(egsIdParamSchema), getEgs);
egsRoutes.post("/:egsId/compliance", validateParams(egsIdParamSchema), runComplianceChecks);
egsRoutes.get("/:egsId/compliance", validateParams(egsIdParamSchema), getComplianceResults);
egsRoutes.post("/:egsId/production-csid", validateParams(egsIdParamSchema), issueProductionCsid);
egsRoutes.patch(
    "/:egsId/production-csid",
    validateParams(egsIdParamSchema),
    validateBody(renewProductionCsidSchema),
    renewProductionCsid
);

export default egsRoutes;
