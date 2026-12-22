import { Router } from "express";
import { verifySupabaseJwt } from "../../middlewares/verifySupabaseJwt";
import { registerStoreController } from "./stores.controller";

export const storesRouter = Router();

storesRouter.post("/register", verifySupabaseJwt, registerStoreController);
