import { Router } from "express";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import {
  acquirePosLockController,
  heartbeatPosLockController,
  listPosLocksController,
  releasePosLockController,
} from "./posLocks.controller";

export const posLocksRouter = Router();

posLocksRouter.use(verifyAppAuth);
posLocksRouter.get("/locks", listPosLocksController);
posLocksRouter.post("/locks/acquire", acquirePosLockController);
posLocksRouter.post("/locks/heartbeat", heartbeatPosLockController);
posLocksRouter.post("/locks/release", releasePosLockController);
