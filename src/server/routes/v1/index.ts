import { Router } from "express";
import egsRoutes from "./egs.routes";

const v1Router = Router();

v1Router.use("/egs", egsRoutes);

export default v1Router;
