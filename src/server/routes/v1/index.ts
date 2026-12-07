import { Router } from "express";
import egsRoutes from "./egs.routes";
import invoicesRoutes from "./invoices.routes";

const v1Router = Router();

v1Router.use("/egs", egsRoutes);
v1Router.use("/egs/:egsId/invoices", invoicesRoutes);

export default v1Router;
