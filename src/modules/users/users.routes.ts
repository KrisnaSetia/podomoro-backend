import { Router } from "express";
import { requireRole } from "../../middlewares/requireRole";
import { verifyAppAuth } from "../../middlewares/verifyAppAuth";
import {
  createUserController,
  deleteUserController,
  listUsersController,
  toggleUserActiveController,
  updateUserController,
} from "./users.controller";

export const usersRouter = Router();
usersRouter.use(verifyAppAuth, requireRole("owner"));

usersRouter.get("/", listUsersController);
usersRouter.post("/", createUserController);
usersRouter.patch("/:userId", updateUserController);
usersRouter.patch("/:userId/toggle-active", toggleUserActiveController);
usersRouter.delete("/:userId", deleteUserController);
